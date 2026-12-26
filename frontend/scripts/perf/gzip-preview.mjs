import { once } from 'node:events'
import { createServer, request } from 'node:http'
import { pipeline } from 'node:stream'
import { constants, createGzip } from 'node:zlib'

const text = new Set([
  'text/plain', 'text/html', 'text/css', 'text/javascript', 'text/xml', 'text/csv',
  'application/json', 'application/javascript', 'application/xml', 'application/manifest+json', 'image/svg+xml',
])

export function compressible(method, accept, status, headers) {
  if (method === 'HEAD' || status < 200 || [204, 205, 206, 304].includes(status)) return false
  if (headers['content-encoding'] || headers['content-range'] || headers['content-length'] === '0') return false
  const control = String(headers['cache-control'] ?? '').toLowerCase()
  if (control.split(',').some(entry => entry.trim() === 'no-transform')) return false
  const mime = String(headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
  if (mime.includes('stream') || !text.has(mime) && !mime.endsWith('+json')) return false
  return String(accept).toLowerCase().split(',').some(item => {
    const [encoding, ...params] = item.split(';').map(part => part.trim())
    return encoding === 'gzip' && params.every(param => !param.startsWith('q=') || Number(param.slice(2)) > 0)
  })
}

export async function gzipPreview(origin) {
  const target = new URL(origin)
  if (target.origin !== origin || target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || !target.port)
    throw Error('Expected a local preview')
  let host
  const server = createServer((incoming, outgoing) => {
    if (incoming.headers.host !== host || !incoming.url.startsWith('/') || incoming.url.startsWith('//')) {
      outgoing.writeHead(400).end()
      return
    }
    const method = incoming.method
    const headers = { ...incoming.headers, 'accept-encoding': 'identity' }
    const upstream = request({ hostname: target.hostname, port: target.port, method, path: incoming.url, headers }, response => {
      const status = response.statusCode
      const result = { ...response.headers }
      const compress = compressible(method, incoming.headers['accept-encoding'], status, result)
      const streams = [response]
      if (compress) {
        delete result['content-length']
        delete result['content-md5']
        if (result.etag && !result.etag.startsWith('W/')) result.etag = 'W/' + result.etag
        result['content-encoding'] = 'gzip'
        result.vary = result.vary ? result.vary + ', Accept-Encoding' : 'Accept-Encoding'
        const html = result['content-type'].toLowerCase().startsWith('text/html')
        streams.push(createGzip({ level: 6, flush: html ? constants.Z_SYNC_FLUSH : constants.Z_NO_FLUSH }))
      }
      outgoing.writeHead(status, result)
      outgoing.flushHeaders()
      pipeline([...streams, outgoing], error => {
        if (error) upstream.destroy()
      })
    })
    upstream.on('error', () => {
      if (!outgoing.headersSent) outgoing.writeHead(502).end()
      else outgoing.destroy()
    })
    incoming.on('error', () => upstream.destroy())
    outgoing.on('close', () => {
      if (!outgoing.writableFinished) upstream.destroy()
    })
    incoming.pipe(upstream)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  host = '127.0.0.1:' + server.address().port
  return {
    origin: 'http://' + host,
    close: () => new Promise(resolve => {
      server.close(resolve)
      server.closeAllConnections()
    }),
  }
}
