import { createCfAuth } from '@cloudflare/workers-auth/cf'
import { randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import type { Plugin } from 'vite'
import catalog from '../src/application/radio/catalog.json' with { type: 'json' }

const files = new Set(catalog.flatMap(({ songs }) => songs.map(({ file }) => file)))

function byteRange(range: string, size: number) {
  if (!range.startsWith('bytes=')) return
  const parts = range.slice(6).split('-')
  if (parts.length !== 2 || !parts.some(Boolean)) return
  if (parts.some((part) => Array.from(part).some((digit) => digit < '0' || digit > '9'))) return
  const [first, last] = parts
  const start = first ? Number(first) : Math.max(0, size - Number(last))
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1
  if (start <= end) return { start, end }
}

async function requireLogin(): Promise<never> {
  throw new Error('Run cf auth login and select an account first')
}

function streamingTrack(body: ReadableStream<Uint8Array>, size: number, invalidate: () => void) {
  const bytes = Buffer.alloc(size)
  let received = 0
  let failed = false
  let update = Promise.withResolvers<void>()

  async function fill() {
    const reader = body.getReader()
    while (received < size) {
      const { done, value } = await reader.read()
      if (done) throw new Error('Incomplete radio track')
      bytes.set(value, received)
      received += value.length
      update.resolve()
      update = Promise.withResolvers<void>()
    }
  }
  void fill().catch(() => {
    failed = true
    invalidate()
    update.resolve()
  })

  async function* range(start: number, end: number) {
    let offset = start
    while (offset <= end) {
      if (failed) throw new Error('Radio stream interrupted')
      if (offset >= received) {
        await update.promise
        continue
      }
      const next = Math.min(received, end + 1)
      yield bytes.subarray(offset, next)
      offset = next
    }
  }
  return { size, range }
}

export function privateRadio(): Plugin {
  const auth = createCfAuth({
    userAgent: 'shiba-radio',
    logger: { ...console, debug() {} },
    prompt: requireLogin,
    select: requireLogin,
    isNoDefaultValueProvidedError: () => true,
  })

  let account = auth.getActiveAccountId({})
  async function download(file: string, signal: AbortSignal, invalidate: () => void) {
    const token = process.env.CLOUDFLARE_API_TOKEN || await auth.getOAuthTokenFromLocalState()
    if (!token) return requireLogin()
    account ??= await auth.getOrSelectAccountId({})
    const response = await fetch(
      'https://api.cloudflare.com/client/v4/accounts/' + account + '/r2/buckets/shiba/objects/radio/' + file,
      { headers: { Authorization: 'Bearer ' + token }, signal, redirect: 'error' },
    )
    const size = Number(response.headers.get('content-length'))
    if (!response.ok || !response.body || !Number.isSafeInteger(size) || size <= 0 || size > 32 * 1024 * 1024) {
      throw new Error('Invalid R2 response')
    }
    return streamingTrack(response.body, size, invalidate)
  }

  const base = '/_radio/' + randomUUID()
  const cache = new Map<string, { track: ReturnType<typeof download>; controller: AbortController }>()
  function load(file: string) {
    const cached = cache.get(file)
    if (cached) {
      cache.delete(file)
      cache.set(file, cached)
      return cached.track
    }
    if (cache.size >= 10) {
      const oldest = cache.entries().next().value
      if (oldest) {
        cache.delete(oldest[0])
        oldest[1].controller.abort()
      }
    }
    const controller = new AbortController()
    function invalidate() {
      if (!controller.signal.aborted) cache.delete(file)
    }
    const track = download(file, AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]), invalidate)
    void track.catch(invalidate)
    cache.set(file, { track, controller })
    return track
  }

  return {
    name: 'private-radio',
    apply: 'serve',
    config: () => ({
      define: { 'import.meta.env.VITE_RADIO_BASE_URL': JSON.stringify(base) },
    }),
    configureServer(server) {
      server.middlewares.use(base, async (req, res) => {
        const file = (req.url ?? '').slice(1)
        if (
          req.headers.host !== '127.0.0.1:' + req.socket.localPort ||
          req.socket.remoteAddress !== '127.0.0.1' ||
          (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
          !files.has(file) ||
          (req.method !== 'GET' && req.method !== 'HEAD')
        ) {
          res.writeHead(404).end()
          return
        }
        res.setHeader('Cache-Control', 'private, no-store')
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
        try {
          const track = await load(file)
          if (res.destroyed) return
          const range = req.headers.range
          const bounds = range ? byteRange(range, track.size) : { start: 0, end: track.size - 1 }
          if (!bounds) {
            res.writeHead(416, { 'Content-Range': 'bytes */' + track.size }).end()
            return
          }
          const { start, end } = bounds
          if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${track.size}`)
          res.writeHead(range ? 206 : 200, {
            'Accept-Ranges': 'bytes',
            'Content-Type': 'audio/mpeg',
            'Content-Length': end - start + 1,
          })
          if (req.method === 'HEAD') res.end()
          else await pipeline(track.range(start, end), res)
        } catch {
          if (!res.headersSent) res.writeHead(502).end()
          else res.destroy()
        }
      })
    },
  }
}
