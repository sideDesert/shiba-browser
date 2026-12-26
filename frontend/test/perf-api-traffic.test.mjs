import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { compare } from '../scripts/perf/compare.mjs'
import { compressible, gzipPreview } from '../scripts/perf/gzip-preview.mjs'
import { endpoint, observeTraffic } from '../scripts/perf/traffic.mjs'
import { reportTraffic } from '../scripts/perf/traffic-report.mjs'

const origin = 'http://127.0.0.1:4444'
const history = origin + '/api/rooms?action=history&room=private-key'

async function fixture(resources = []) {
  const client = new EventEmitter()
  client.send = async method => assert.equal(method, 'Network.enable')
  client.detach = async () => {}
  const page = { context: () => ({ newCDPSession: async () => client }), evaluate: async () => resources }
  let step = 'desktop'
  const { stop } = await observeTraffic(page, origin, () => step)
  const emit = (event, requestId, data) => client.emit('Network.' + event, { requestId, ...data })
  const start = (id, timestamp, url = history, method = 'GET', extra = {}) => emit('requestWillBeSent', id, {
    timestamp, wallTime: timestamp, type: 'Fetch',
    request: { url, method, headers: { authorization: 'Bearer hidden' }, postData: 'personal text' }, ...extra,
  })
  const respond = (id, timestamp, headers = {}, extra = {}) => emit('responseReceived', id, {
    timestamp, hasExtraInfo: true, response: { status: 200, headers, ...extra },
  })
  const finish = (id, timestamp, encodedDataLength) => emit('loadingFinished', id, { timestamp, encodedDataLength })
  return { emit, start, respond, finish, stop, step: name => { step = name } }
}

test('only allowlisted endpoints and operation names leave the collector', async () => {
  assert.equal(endpoint(new URL(origin + '/api/friends?q=private-key'), origin), 'friends.search')
  assert.equal(endpoint(new URL(origin + '/api/rooms?action=private-key'), origin), 'rooms.other')
  assert.equal(endpoint(new URL(origin + '/api/unknown/private-key'), origin), 'api.other')
  const { start, emit, respond, finish, stop } = await fixture([{ url: history, start: 1000, decoded: 9000, encoded: 620 }])
  const raw = 'HTTP/1.1 200 OK\r\nSet-Cookie: hidden\r\n\r\n'
  start(1, 1)
  emit('requestWillBeSentExtraInfo', 1, { headers: { Cookie: 'hidden' } })
  emit('responseReceivedExtraInfo', 1, { statusCode: 200, headersText: raw })
  respond(1, 1.02, { 'Content-Encoding': 'gzip' }, { timing: { requestTime: 1.001, receiveHeadersStart: 8 } })
  emit('dataReceived', 1, { dataLength: 9000, encodedDataLength: 0 })
  finish(1, 1.1, 700)
  start(2, 1.2, 'https://external.invalid/private-key')
  const report = await stop()
  const saved = JSON.stringify(report)
  for (const secret of ['private-key', 'hidden', 'personal text', 'Bearer', 'Cookie', origin, 'external.invalid', '/api/']) {
    assert.ok(!saved.includes(secret))
  }
  const row = report.waterfall[0]
  assert.equal(report.summary.all.requests, 1)
  assert.equal(row.endpoint, 'rooms.history')
  assert.equal(row.encoding, 'gzip')
  assert.equal(row.headersBytes, raw.length)
  assert.equal(row.transferBytes, 700)
  assert.equal(row.encodedBytes, 620)
  assert.equal(row.decodedBytes, 9000)
  assert.equal(row.startMs, 0)
  assert.equal(row.headersMs, 20)
  assert.equal(row.endMs, 100)
  assert.equal(row.ttfbMs, 9)
  assert.equal(report.endpoints['GET rooms.history'].ttfbMs.p95, 9)
  assert.equal(report.steps.desktop.durationMs.p50, 100)
})

test('late DevTools response notifications cannot put the headers after completion', async () => {
  const { start, respond, finish, stop } = await fixture()
  start(1, 1)
  respond(1, 1.9, {}, { timing: { requestTime: 1, receiveHeadersStart: 60, receiveHeadersEnd: 70 } })
  finish(1, 1.1, 78)
  start(2, 2)
  respond(2, 2.3)
  finish(2, 2.1, 78)
  const { waterfall, summary } = await stop()
  assert.equal(waterfall[0].headersMs, 70)
  assert.equal(waterfall[1].headersMs, null)
  assert.equal(waterfall[1].ttfbMs, null)
  assert.equal(summary.api.ttfbMs.n, 1)
  assert.equal(summary.api.durationMs.n, 2)
})

test('overlap, repeated polls and duplicates use exact read targets across step boundaries', async () => {
  const { start, respond, finish, step, stop } = await fixture()
  start(1, 1)
  respond(1, 1.05)
  step('lounge')
  start(2, 1.1, history + '2')
  start(3, 1.2)
  finish(2, 1.25, 150)
  finish(3, 1.3, 130)
  finish(1, 1.4, 200)
  start(4, 1.45)
  start(5, 1.46, history, 'POST')
  start(6, 1.47, history, 'POST')
  const report = await stop()
  assert.equal(report.summary.api.requests, 6)
  assert.equal(report.summary.api.maxConcurrent, 3)
  assert.equal(report.summary.api.overlapping, 4)
  assert.equal(report.summary.api.duplicates, 1)
  assert.equal(report.summary.api.repeats, 2)
  assert.equal(report.waterfall[2].duplicateOf, 1)
  assert.equal(report.waterfall[3].repeatOf, 3)
  assert.equal(report.waterfall[3].duplicateOf, null)
  assert.equal(report.steps.lounge.durationMs.n, 2)
  assert.equal(report.summary.api.durationMs.p95, 400)
  assert.equal(report.summary.api.outcomes.pending, 3)
})

test('cache hits, 304 responses and unknown partial transfers stay separate', async () => {
  const { start, emit, respond, finish, stop } = await fixture()
  start(1, 2, origin + '/cached.js', 'GET', { type: 'Script' })
  emit('requestServedFromCache', 1)
  respond(1, 2.01, { 'content-length': '220' }, { fromDiskCache: true })
  emit('dataReceived', 1, { dataLength: 220, encodedDataLength: 0 })
  finish(1, 2.02, 0)
  start(2, 2.1)
  respond(2, 2.2)
  finish(2, 2.3, 0)
  const headersText = 'HTTP/1.1 304 Not Modified\r\n\r\n'
  emit('responseReceivedExtraInfo', 2, { statusCode: 304, headersText })
  start(3, 2.4)
  emit('loadingFailed', 3, { timestamp: 2.6, canceled: true, errorText: 'private-key' })
  const { waterfall, summary } = await stop()
  assert.equal(waterfall[0].endpoint, 'asset.Script')
  assert.deepEqual(summary.assets.cache, { disk: 1 })
  assert.equal(summary.assets.encodedBytes, 0)
  assert.equal(summary.assets.decodedBytes, 220)
  assert.equal(waterfall[1].status, 304)
  assert.equal(waterfall[1].cache, 'revalidated')
  assert.equal(waterfall[1].transferBytes, headersText.length)
  assert.equal(waterfall[2].transferBytes, null)
  assert.equal(summary.api.observations.transferBytes, 1)
  assert.equal(summary.api.durationMs.n, 1)
  assert.equal(summary.api.outcomes.canceled, 1)
})

test('redirects reuse a CDP request ID while preserving separate status, timing and upload rows', async () => {
  const { start, emit, respond, finish, stop } = await fixture()
  start('a', 5, history, 'POST')
  emit('requestWillBeSentExtraInfo', 'a', { headers: { 'Content-Length': '900' } })
  emit('responseReceivedExtraInfo', 'a', { statusCode: 303 })
  start('a', 5.1, origin + '/api/notifications', 'GET', {
    redirectHasExtraInfo: true, redirectResponse: { status: 303, encodedDataLength: 112 },
  })
  respond('a', 5.2, { 'content-length': '2' })
  emit('responseReceivedExtraInfo', 'a', { statusCode: 200 })
  finish('a', 5.3, 202)
  const { waterfall: rows } = await stop()
  assert.equal(rows[0].uploadBytes, 900)
  assert.equal(rows[0].status, 303)
  assert.equal(rows[0].transferBytes, 112)
  assert.equal(rows[1].uploadBytes, 0)
  assert.equal(rows[1].status, 200)
  assert.equal(rows[1].encodedBytes, 2)
  assert.equal(rows[1].durationMs, 200)
})

test('gzip accepts compressible text and leaves streams, partial, encoded and binary responses alone', async () => {
  const eligible = (type, headers = {}) => compressible('GET', 'br, gzip', 200, { 'content-type': type, ...headers })
  for (const mime of ['text/html', 'application/json; charset=utf-8', 'application/javascript', 'text/javascript', 'text/css']) {
    assert.ok(eligible(mime))
  }
  for (const mime of ['text/event-stream', 'application/stream+json', 'application/x-ndjson', 'image/png', 'video/webm', 'audio/wav']) assert.ok(!eligible(mime))
  for (const headers of [{ 'content-range': 'bytes 0-20/100' }, { 'content-encoding': 'br' }, { 'cache-control': 'private, no-transform' }]) {
    assert.ok(!eligible('text/plain', headers))
  }
  assert.ok(!compressible('GET', 'gzip;q=0', 200, { 'content-type': 'text/css' }))
  assert.ok(!compressible('HEAD', 'gzip', 200, { 'content-type': 'text/css' }))
  assert.ok(!compressible('GET', 'gzip', 206, { 'content-type': 'text/css' }))
  await assert.rejects(gzipPreview('https://external.invalid'))
})

test('traffic reports pool like trials only and cannot enter timing comparisons', async () => {
  const { start, respond, finish, stop } = await fixture()
  start(1, 1)
  respond(1, 1.1)
  finish(1, 1.2, 123)
  const trial = {
    journey: 'chat', engine: 'chromium', version: '1', profile: { width: 1280, height: 800, scale: 1 },
    settings: { profile: 'laptop', traffic: true, cpu: 1, latency: 0, bandwidth: 0, delay: 0, cycles: 1 },
    rows: [{ name: 'desktop', duration: 1 }, { name: 'chat', duration: 1 }],
    responses: [], errors: [], run: 1, traffic: await stop(),
  }
  const gzip = { ...trial, settings: { ...trial.settings, gzip: true } }
  const groups = reportTraffic([trial, { ...trial, run: 2 }, gzip])
  assert.equal(groups.length, 2)
  assert.equal(groups[0].summary.api.requests, 2)
  assert.equal(groups[0].summary.api.maxConcurrent, 1)
  assert.throws(() => reportTraffic([{ ...trial, errors: ['failed'] }]))
  assert.throws(() => reportTraffic([trial, trial]))
  assert.ok(compare([trial], [trial]).errors.length)
})
