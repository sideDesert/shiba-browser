import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { setImmediate as tick } from 'node:timers/promises'
import { QueryObserver } from '@tanstack/react-query'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } })
after(() => vite.close())
const { openChat } = await vite.ssrLoadModule('/src/features/rooms/chat/room-chat.ts')
const { liveApi } = await vite.ssrLoadModule('/src/features/rooms/live-api.ts')
const { createQueryClient } = await vite.ssrLoadModule('/src/lib/query.ts')

test('bursts of room events reuse pending reads and refresh once for changes that arrived in flight', async t => {
  const client = createQueryClient()
  const session = openChat('group:room', client, new Map())
  let emit
  t.mock.method(liveApi, 'subscribe', (_, handler) => { emit = handler; return () => {} })
  const gate = Promise.withResolvers()
  let revision = 0
  const keys = [session.history.queryKey, ['notifications', 'user'], ['rooms'], ['room', 'room', 'members']]
  const queries = keys.map(queryKey => {
    client.setQueryData(queryKey, 0)
    const read = t.mock.fn(async ({ signal }) => {
      const snapshot = revision
      await gate.promise
      signal.throwIfAborted()
      return snapshot
    })
    const observer = new QueryObserver(client, { queryKey, staleTime: Infinity, queryFn: read })
    t.after(observer.subscribe(() => {}))
    return read
  })
  t.after(session.connect())
  for (let i = 0; i < 20; i++) {
    revision++
    emit('messages')
    emit('membership')
    await tick()
  }
  gate.resolve()
  await tick()
  for (const [i, read] of queries.entries()) {
    assert.equal(read.mock.callCount(), 2, String(keys[i]))
    assert.equal(read.mock.calls[0].arguments[0].signal.aborted, false)
    assert.equal(client.getQueryData(keys[i]), revision)
  }
})

test('an event during a failed read retries once and a pending refresh cannot reach replacement queries', async t => {
  const client = createQueryClient()
  const session = openChat('group:room', client, new Map())
  let emit
  t.mock.method(liveApi, 'subscribe', (_, handler) => { emit = handler; return () => {} })
  t.after(session.connect())
  const queryKey = ['notifications', 'user']
  const first = Promise.withResolvers()
  const last = Promise.withResolvers()
  const responses = [first.promise, 2, last.promise]
  const read = t.mock.fn(() => responses.shift())
  const observer = new QueryObserver(client, { queryKey, queryFn: read })
  const unsubscribe = observer.subscribe(() => {})
  emit('messages')
  emit('messages')
  first.reject(new Error('offline'))
  await tick()
  assert.equal(client.getQueryData(queryKey), 2)
  emit('messages')
  emit('messages')
  unsubscribe()
  client.clear()
  client.setQueryData(queryKey, 5)
  const fresh = t.mock.fn(async () => 6)
  const replacement = new QueryObserver(client, { queryKey, staleTime: Infinity, queryFn: fresh })
  t.after(replacement.subscribe(() => {}))
  last.resolve(3)
  await tick()
  assert.equal(read.mock.callCount(), 3)
  assert.equal(fresh.mock.callCount(), 0)
  assert.equal(client.getQueryData(queryKey), 5)
})

test('revocation closes the event queue before an outstanding history read finishes', async t => {
  const client = createQueryClient()
  const session = openChat('group:room', client, new Map())
  let emit
  t.mock.method(liveApi, 'subscribe', (_, handler) => { emit = handler; return () => {} })
  const gate = Promise.withResolvers()
  const read = t.mock.fn(() => gate.promise)
  const observer = new QueryObserver(client, { queryKey: session.history.queryKey, queryFn: read })
  t.after(observer.subscribe(() => {}))
  t.after(session.connect())
  emit('messages')
  emit('room-deleted')
  gate.resolve([])
  await tick()
  assert.equal(session.deleted, true)
  assert.equal(client.getQueryData(session.history.queryKey), undefined)
  assert.equal(read.mock.callCount(), 1)
})

test('a stuck read cannot hold up a call event or a ready event after switching chats', async t => {
  const client = createQueryClient()
  const session = openChat('group:room', client, new Map())
  let emit
  t.mock.method(liveApi, 'subscribe', (_, handler) => { emit = handler; return () => {} })
  const gate = Promise.withResolvers()
  const calls = t.mock.fn(({ signal }) => { signal.throwIfAborted(); return gate.promise })
  const history = t.mock.fn(({ signal }) => { signal.throwIfAborted(); return gate.promise })
  const observe = (queryKey, queryFn) => {
    const observer = new QueryObserver(client, { queryKey, queryFn })
    t.after(observer.subscribe(() => {}))
  }
  observe(['room', 'room', 'call'], calls)
  observe(session.history.queryKey, history)
  const leave = session.connect()
  emit('browser')
  assert.equal(calls.mock.callCount(), 2)
  assert.ok(calls.mock.calls[0].arguments[0].signal.aborted)
  emit('messages')
  leave()
  const old = emit
  t.after(session.connect())
  old('ready')
  assert.equal(history.mock.callCount(), 1)
  emit('ready')
  assert.equal(history.mock.callCount(), 2)
  assert.ok(history.mock.calls[0].arguments[0].signal.aborted)
  gate.resolve([])
  await tick()
  assert.equal(history.mock.callCount(), 2)
  assert.equal(calls.mock.callCount(), 3)
})

test('one pending follow-up has a fixed deadline even under a continuing message burst', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const client = createQueryClient()
  const session = openChat('group:room', client, new Map())
  let emit
  t.mock.method(liveApi, 'subscribe', (_, handler) => { emit = handler; return () => {} })
  const gate = Promise.withResolvers()
  const read = t.mock.fn(({ signal }) => { signal.throwIfAborted(); return gate.promise })
  const observer = new QueryObserver(client, { queryKey: session.history.queryKey, queryFn: read })
  t.after(observer.subscribe(() => {}))
  t.after(session.connect())
  emit('messages')
  t.mock.timers.tick(4990)
  emit('messages')
  assert.equal(read.mock.callCount(), 1)
  t.mock.timers.tick(10)
  assert.equal(read.mock.callCount(), 2)
  assert.ok(read.mock.calls[0].arguments[0].signal.aborted)
  gate.resolve([])
  await tick()
  assert.equal(read.mock.callCount(), 2)
})

test('the initial subscription keeps the first history response and checks once for a missed update', async t => {
  const client = createQueryClient()
  const session = openChat('group:room', client, new Map())
  let emit
  t.mock.method(liveApi, 'subscribe', (_, handler) => { emit = handler; return () => {} })
  const gate = Promise.withResolvers()
  const results = [gate.promise, ['latest']]
  const read = t.mock.fn(() => results.shift())
  const observer = new QueryObserver(client, { queryKey: session.history.queryKey, queryFn: read })
  const seen = []
  t.after(observer.subscribe(({ data }) => { if (data) seen.push(data[0]) }))
  t.after(session.connect())
  emit('ready')
  assert.equal(read.mock.callCount(), 1)
  gate.resolve(['initial'])
  await tick()
  assert.equal(read.mock.callCount(), 2)
  assert.deepEqual([...new Set(seen)], ['initial', 'latest'])
})
