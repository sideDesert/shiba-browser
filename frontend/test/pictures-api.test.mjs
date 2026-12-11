import { configureImageStore } from './image-store-fixture.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import sharp from 'sharp'
import server from '../dist/server/server.js'

test('authenticated photo uploads normalize, validate, and store only WebP', async t => {
  const requests = []
  const s3 = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    requests.push({ headers: req.headers, path: req.url, bytes: Buffer.concat(chunks) })
    res.writeHead(200)
    res.end()
  })
  s3.listen(0, '127.0.0.1')
  await once(s3, 'listening')
  t.after(() => s3.close())
  configureImageStore(t, { SHIBA_IMAGE_ENDPOINT: 'http://127.0.0.1:' + s3.address().port,
    SHIBA_PUBLIC_ORIGIN: 'https://shiba.test' })
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test')
    return Response.json({ id: '7efec22d-4025-4fe2-a825-48460f56048f', display_name: 'Mina' })
  })
  const upload = (body, overrides = {}) => server.fetch(new Request('https://shiba.test/api/pictures', {
    method: 'POST', duplex: 'half', body, headers: { Origin: 'https://shiba.test',
      Cookie: 'shiba_access=test', 'Content-Type': 'image/png', ...overrides },
  }))
  const png = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#112233' } })
    .withMetadata().png().toBuffer()

  assert.equal((await upload(png, { Cookie: '' })).status, 401)
  assert.equal((await upload(png, { Origin: 'https://other.test' })).status, 403)
  assert.equal((await upload(png, { 'Content-Type': 'image/svg+xml' })).status, 415)
  assert.equal((await upload(png, { 'Content-Type': 'image/jpeg' })).status, 415)
  assert.equal((await upload(png, { 'Content-Length': '6000000' })).status, 413)
  const chunk = Buffer.alloc(1024 * 1024)
  const streamed = new ReadableStream({ pull(controller) { controller.enqueue(chunk) } })
  assert.equal((await upload(streamed)).status, 413)
  const wide = await sharp({ create: { width: 9000, height: 1, channels: 3, background: '#112233' } }).png().toBuffer()
  assert.equal((await upload(wide)).status, 422)
  assert.equal(requests.length, 0)
  const success = await upload(png)
  assert.equal(success.status, 201)
  const { url } = await success.json()
  const [stored] = requests
  assert.equal(stored.headers['content-type'], 'image/webp')
  assert.equal(stored.headers.authorization.startsWith('AWS4-HMAC-SHA256 '), true)
  assert.equal(url, 'https://images.example.test/pictures/' + createHash('sha256').update(stored.bytes).digest('hex') + '.webp')
  assert.equal(new URL(stored.path, 'http://local').pathname, '/portraits' + new URL(url).pathname)
  const meta = await sharp(stored.bytes).metadata()
  assert.equal(meta.format, 'webp')
  assert.equal(meta.width, 512)
  assert.equal(meta.height, 341)
  assert.equal(meta.exif, undefined)
  assert.deepEqual(await (await upload(png)).json(), { url })
})
