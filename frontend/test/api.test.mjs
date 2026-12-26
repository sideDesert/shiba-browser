import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod'
import { api, ApiError } from '../src/lib/api.ts'

test('JSON verbs encode values and return the parsed schema output', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push(options)
    assert.equal(path, '/sample')
    return Response.json({ name: ' mina ', extra: 'omitted' })
  })
  const schema = z.object({ name: z.string().trim() })
  const body = { name: 'Mina', tags: ['a'] }
  assert.deepEqual(await api.get('/sample', schema, { headers: { Accept: 'application/vnd.test+json' } }), { name: 'mina' })
  await api.post('/sample', body, schema)
  await api.put('/sample', body, schema, { headers: { 'X-Trace': 'test' } })
  await api.patch('/sample', null, schema)
  await api.delete('/sample', schema)
  assert.deepEqual(calls.map(call => call.method), ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
  assert.deepEqual(calls.map(call => call.body), [undefined, JSON.stringify(body), JSON.stringify(body), 'null', undefined])
  const headers = calls.map(call => new Headers(call.headers))
  assert.equal(headers[0].get('accept'), 'application/vnd.test+json')
  assert.equal(headers[0].has('content-type'), false)
  assert.equal(headers[1].get('accept'), 'application/json')
  assert.equal(headers[1].get('content-type'), 'application/json')
  assert.equal(headers[2].get('x-trace'), 'test')
})

test('the requested schema controls whether an empty successful response is valid', async t => {
  t.mock.method(globalThis, 'fetch', () => new Response(null, { status: 204 }))
  assert.equal(await api.delete('/sample', z.void()), undefined)
  await assert.rejects(api.get('/sample', z.array(z.string())), { name: 'ApiError', status: 204, code: 'invalid_response' })
})

test('malformed JSON, invalid payloads, and HTTP errors surface distinct failures', async t => {
  const cases = [
    [new Response('{'), 'invalid_json', 200],
    [Response.json({ items: 42 }), 'invalid_response', 200],
    [new Response('private upstream error', { status: 502 }), 'request_failed', 502],
    [Response.json({ error: 'not_member', message: 'Join first.' }, { status: 403 }), 'not_member', 403],
  ]
  for (const [response, code, status] of cases) {
    const mock = t.mock.method(globalThis, 'fetch', () => response)
    await assert.rejects(api.get('/sample', z.array(z.string())), error => {
      assert.ok(error instanceof ApiError)
      assert.equal(error.status, status)
      assert.equal(error.code, code)
      assert.equal(error.message.includes('private upstream error'), false)
      if (code === 'not_member') assert.equal(error.message, 'Join first.')
      return true
    })
    mock.mock.restore()
  }
})

test('aborting during body transfer reaches fetch and preserves the cancellation reason', async t => {
  const abort = new AbortController()
  const transfer = Promise.withResolvers()
  t.mock.method(globalThis, 'fetch', (path, { signal }) => {
    assert.equal(signal, abort.signal)
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('['))
        signal.addEventListener('abort', () => controller.error(signal.reason), { once: true })
      },
      pull() { transfer.resolve() },
    }))
  })
  const pending = api.get('/sample', z.array(z.string()), { signal: abort.signal })
  await transfer.promise
  abort.abort()
  await assert.rejects(pending, error => error === abort.signal.reason)
})

test('private validation reuses only the exact validated object, schema and URL', async t => {
  const schema = z.array(z.string())
  const tag = 'W/"same"'
  const validators = []
  t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.equal(options.cache, 'no-store')
    const sent = options.headers.get('If-None-Match')
    validators.push(sent)
    if (sent) return new Response(null, { status: 304, headers: { ETag: tag } })
    return Response.json(['ok'], { headers: { ETag: tag } })
  })
  const value = await api.getValidated('/one', schema)
  assert.equal(await api.getValidated('/one', schema, value), value)
  assert.notEqual(await api.getValidated('/two', schema, value), value)
  assert.notEqual(await api.getValidated('/one', schema, [...value]), value)
  assert.notEqual(await api.getValidated('/one', z.array(z.string()), value), value)
  assert.deepEqual(validators, [null, tag, null, null, null])
})

test('a missing or mismatched validator never authorizes reuse', async t => {
  const schema = z.array(z.string())
  let count = 0
  t.mock.method(globalThis, 'fetch', () => ++count === 1
    ? Response.json(['ok'], { headers: { ETag: '"old"' } })
    : new Response(null, { status: 304, headers: { ETag: '"new"' } }))
  const prior = await api.getValidated('/one', schema)
  await assert.rejects(api.getValidated('/one', schema, prior), { status: 304 })
  await assert.rejects(api.getValidated('/one', schema), { status: 304 })
})
