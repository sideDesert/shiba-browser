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

test('direct acknowledgements catch up the active peer once without waiting or resetting the read deadline', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 100_000 })
  const client = createQueryClient()
  t.after(() => client.clear())
  const pending = Promise.withResolvers()
  const read = t.mock.method(liveApi, 'directHistory', async () => [])
  const peer = { id: 'z', userId: 'peer', createdAt: '2026-01-02T12:00:01.000123Z', content: 'peer' }
  const sent = { id: 'a', userId: 'me', createdAt: '2026-01-02T12:00:01.000124Z', content: 'first' }
  const post = t.mock.method(liveApi, 'directSend', async (_, content) => content === 'first'
    ? sent : { ...sent, id: content, content, createdAt: '2026-01-02T12:00:02Z' })
  const chat = openChat('direct:peer', client, new Map())
  const observer = new QueryObserver(client, chat.history)
  t.after(observer.subscribe(() => {}))
  const leave = chat.connect()
  await tick()
  assert.equal(read.mock.callCount(), 1)
  read.mock.mockImplementationOnce(() => pending.promise)
  chat.setDraft('first')
  assert.equal(await chat.send(), true)
  assert.equal(chat.controls().sending, false)
  assert.equal(read.mock.callCount(), 2)
  chat.setDraft('second')
  assert.equal(await chat.send(), true)
  assert.equal(read.mock.callCount(), 2)
  pending.resolve([peer, sent])
  await tick()
  assert.deepEqual(client.getQueryData(chat.history.queryKey).map(m => m.id), ['z', 'a', 'second'])
  assert.equal(chat.pollInterval(), 1000)
  t.mock.timers.tick(450)
  chat.setDraft('third')
  assert.equal(await chat.send(), true)
  assert.equal(chat.pollInterval(), 550)
  assert.equal(read.mock.callCount(), 2)
  t.mock.timers.tick(11_000)
  await client.fetchQuery(chat.history)
  assert.equal(chat.pollInterval(), 2000)
  t.mock.timers.tick(20_000)
  await client.fetchQuery(chat.history)
  assert.equal(chat.pollInterval(), 3000)
  leave()
  chat.setDraft('detached')
  assert.equal(await chat.send(), true)
  assert.equal(read.mock.callCount(), 4)
  assert.equal(post.mock.callCount(), 4)
})

test('a direct send during a poll preserves the read, acknowledgement and next draft', async t => {
  const client = createQueryClient()
  t.after(() => client.clear())
  const gate = Promise.withResolvers()
  const read = t.mock.method(liveApi, 'directHistory', () => gate.promise)
  const message = { id: 'sent', userId: 'me', createdAt: '2026-01-02T12:00:02Z', content: 'first' }
  t.mock.method(liveApi, 'directSend', async () => message)
  const chat = openChat('direct:peer', client, new Map())
  t.after(chat.connect())
  const observer = new QueryObserver(client, chat.history)
  t.after(observer.subscribe(() => {}))
  chat.setDraft('first')
  const sent = chat.send()
  chat.setDraft('next')
  assert.equal(chat.controls().pendingText, 'first')
  assert.equal(await sent, true)
  assert.equal(chat.draft(), 'next')
  assert.equal(chat.controls().pendingText, undefined)
  assert.equal(read.mock.callCount(), 1)
  assert.equal(read.mock.calls[0].arguments[1].aborted, false)
  gate.resolve([{ id: 'earlier', userId: 'peer', createdAt: '2026-01-02T12:00:01Z', content: 'other' }])
  await tick()
  assert.deepEqual(client.getQueryData(chat.history.queryKey).map(m => m.id), ['earlier', 'sent'])
})

test('inactive direct histories never wake for sends and errors keep the normal retry cadence', async t => {
  const client = createQueryClient()
  t.after(() => client.clear())
  const read = t.mock.method(liveApi, 'directHistory', async () => { throw new Error('offline') })
  t.mock.method(liveApi, 'directSend', async (_, content) => ({ id: content, createdAt: '2026-01-02T12:00:00Z', content }))
  const chat = openChat('direct:peer', client, new Map())
  t.after(chat.connect())
  const observer = new QueryObserver(client, { ...chat.history, enabled: false })
  t.after(observer.subscribe(() => {}))
  chat.setDraft('🙂'.repeat(51))
  const pending = chat.send()
  assert.equal(chat.controls().pendingText, '🙂'.repeat(48))
  assert.equal(await pending, true)
  chat.setDraft('[image:11111111-1111-4111-8111-111111111111]')
  const image = chat.send()
  assert.equal(chat.controls().pendingText, undefined)
  assert.equal(await image, true)
  assert.equal(read.mock.callCount(), 0)
  await assert.rejects(client.fetchQuery(chat.history), { message: 'offline' })
  assert.equal(chat.pollInterval(observer.getCurrentQuery()), 5000)
})

test('a direct poll that already returned the sent message needs no follow-up on acknowledgement', async t => {
  const client = createQueryClient()
  t.after(() => client.clear())
  const gate = Promise.withResolvers()
  const read = t.mock.method(liveApi, 'directHistory', async () => [])
  const message = { id: 'a', userId: 'me', createdAt: '2026-01-02T12:00:02Z', content: 'seen' }
  t.mock.method(liveApi, 'directSend', () => gate.promise)
  const chat = openChat('direct:peer', client, new Map())
  t.after(chat.connect())
  const observer = new QueryObserver(client, chat.history)
  t.after(observer.subscribe(() => {}))
  await tick()
  chat.setDraft(message.content)
  const posted = chat.send()
  read.mock.mockImplementationOnce(async () => [message])
  await observer.refetch()
  assert.equal(read.mock.callCount(), 2)
  gate.resolve(message)
  assert.equal(await posted, true)
  assert.equal(read.mock.callCount(), 2)
  assert.deepEqual(client.getQueryData(chat.history.queryKey), [message])
})

for (const first of [0, 1]) {
  const order = first ? 'overlay first' : 'lobby first'
  test('overlapping DM views keep polling and catch up once when closing ' + order, async t => {
    const client = createQueryClient()
    t.after(() => client.clear())
    const drafts = new Map()
    const open = () => openChat('direct:peer', client, drafts)
    const sent = { id: 'a', userId: 'me', createdAt: '2026-01-02T12:00:01Z', content: 'sent' }
    const peer = { ...sent, id: 'b', userId: 'peer', content: 'received' }
    const read = t.mock.method(liveApi, 'directHistory', async () => [sent, peer])
    const post = t.mock.method(liveApi, 'directSend', async () => sent)
    const chat = open()
    const leave = [chat.connect(), open().connect()]
    leave[first]()
    assert.equal(chat.connection(), 'polling')
    assert.equal(open(), chat)
    client.setQueryData(chat.history.queryKey, [])
    const observer = new QueryObserver(client, { ...chat.history, staleTime: Infinity })
    t.after(observer.subscribe(() => {}))
    assert.equal(read.mock.callCount(), 0)
    chat.setDraft(sent.content)
    assert.ok(await chat.send())
    await tick()
    assert.equal(post.mock.callCount(), 1)
    assert.equal(read.mock.callCount(), 1)
    assert.deepEqual(client.getQueryData(chat.history.queryKey), [sent, peer])
    leave[1 - first]()
    assert.equal(drafts.size, 0)
    const close = chat.connect()
    leave[0]()
    leave[1]()
    assert.equal(chat.connection(), 'polling')
    let final
    const unsubscribe = chat.subscribe(() => {
      if (chat.connection() === 'detached') final = chat.connect()
    })
    close()
    unsubscribe()
    assert.equal(chat.connection(), 'polling')
    final()
    assert.equal(chat.connection(), 'detached')
  })

  test('overlapping group views share one stream and notify the survivor when closing ' + order, t => {
    const client = createQueryClient()
    const drafts = new Map()
    const open = () => openChat('group:room', client, drafts)
    let emit
    const stop = t.mock.fn()
    const subscribe = t.mock.method(liveApi, 'subscribe', (_, onChange) => { emit = onChange; return stop })
    const removed = [t.mock.fn(), t.mock.fn()]
    const chat = open()
    const silent = chat.connect()
    const close = chat.connect(removed[0])
    emit('ready')
    const leave = [close, open().connect(removed[1])]
    assert.equal(subscribe.mock.callCount(), 1)
    leave[first]()
    assert.equal(stop.mock.callCount(), 0)
    assert.equal(chat.connection(), 'connected')
    emit('room-deleted')
    emit('room-deleted')
    assert.equal(removed[first].mock.callCount(), 0)
    assert.equal(removed[1 - first].mock.callCount(), 1)
    leave[1 - first]()
    leave[1 - first]()
    assert.equal(stop.mock.callCount(), 0)
    silent()
    assert.equal(stop.mock.callCount(), 1)
    assert.equal(drafts.size, 0)
  })
}
