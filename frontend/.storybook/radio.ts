import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import type { Plugin } from 'vite'
import catalog from '../src/application/radio/catalog.json' with { type: 'json' }

const get = promisify(execFile)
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

export function privateRadio(): Plugin {
  const base = '/_radio/' + randomUUID()
  let current: { file: string; bytes: Promise<Buffer> } | undefined
  function load(file: string) {
    if (current && current.file === file) return current.bytes
    const bytes = get('cf', ['r2', 'objects', 'get', 'radio/' + file, '--bucket-name', 'shiba'], {
      encoding: 'buffer',
      maxBuffer: 32 * 1024 * 1024,
      timeout: 60_000,
    }).then(({ stdout }) => stdout)
    current = { file, bytes }
    return bytes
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
          const data = await load(file)
          const range = req.headers.range
          const bounds = range ? byteRange(range, data.length) : { start: 0, end: data.length - 1 }
          if (!bounds) {
            res.writeHead(416, { 'Content-Range': 'bytes */' + data.length }).end()
            return
          }
          const { start, end } = bounds
          if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${data.length}`)
          res.writeHead(range ? 206 : 200, {
            'Accept-Ranges': 'bytes',
            'Content-Type': 'audio/mpeg',
            'Content-Length': end - start + 1,
          })
          res.end(req.method === 'HEAD' ? undefined : data.subarray(start, end + 1))
        } catch {
          if (current && current.file === file) current = undefined
          res.writeHead(502).end()
        }
      })
    },
  }
}
