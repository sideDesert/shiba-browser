import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QueryObserver } from '@tanstack/react-query'
import { createQueryClient } from '../src/lib/query.ts'
import { panelQuery, refreshNotices, summarize } from '../src/features/desktop/notice-feed.ts'
import { updateWindows } from '../src/features/desktop/windows.ts'

test('raising a minimized window preserves its zoom and moves it to the top', () => {
  const run = (type, id) => { stack = updateWindows(stack, { type, id }) }
  let stack = []
  run('open', 'chat')
  run('maximize', 'chat')
  run('minimize', 'chat')
  run('open', 'rooms')
  const previous = stack
  run('minimize', 'chat')
  run('close', 'friends')
  run('open', 'rooms')
  assert.equal(stack, previous)
  run('open', 'chat')
  assert.equal(previous[0].minimized, true)
  assert.deepEqual(stack, [previous[1], { id: 'chat', maximized: true, minimized: false }])
  run('close', 'chat')
  run('open', 'chat')
  assert.equal(stack[1].maximized, false)
})

test('notification stacks combine requests but distinguish dismissed messages from read ones', () => {
  const a = { id: 'a', kind: 'request', target: 'one', count: 1 }
  const b = { ...a, id: 'b', target: 'two' }
  const direct = { ...a, id: 'c', kind: 'direct', count: 3, visible: 0 }
  const group = { ...a, id: 'd', kind: 'group', count: 5, visible: 2 }
  const feed = summarize([a, b, direct, group])
  assert.equal(feed.total, 4)
  assert.equal(feed.chatCount, 8)
  assert.equal(feed.unread.get('direct:one'), 3)
  assert.equal(feed.latest.get('group:one'), group)
  assert.equal(feed.requestCount, 2)
  assert.equal(feed.requestIds, 'a,b')
  assert.equal(summarize(undefined).requestCount, undefined)
  assert.equal(summarize([]).requestCount, 0)

})

test('notification details follow drawer visibility, retry on reopen and never cross users', async t => {
  const client = createQueryClient()
  const item = { id: 'a', kind: 'direct', target: 'peer', count: 1 }
  const requests = []
  const options = (user, open, visible = 1) => ({
    ...panelQuery(user, summarize([{ ...item, visible }]), open),
    queryFn: async () => {
      requests.push(user)
      if (requests.length === 1) throw Error('offline')
      return [user]
    },
  })
  const panel = new QueryObserver(client, options('one', false))
  const unsubscribe = panel.subscribe(() => {})
  t.after(() => { unsubscribe(); client.clear() })
  client.getQueryCache().onOnline()
  panel.setOptions(options('one', true, 0))
  assert.deepEqual(requests, [])
  panel.setOptions(options('one', true))
  await assert.rejects(panel.getCurrentQuery().promise, { message: 'offline' })
  panel.setOptions(options('one', false))
  client.getQueryCache().onFocus()
  assert.deepEqual(requests, ['one'])
  panel.setOptions(options('one', true))
  await panel.getCurrentQuery().promise
  assert.deepEqual(panel.getCurrentResult().data, ['one'])
  panel.setOptions(options('two', true))
  assert.equal(panel.getCurrentResult().data, undefined)
  await panel.getCurrentQuery().promise
  client.getQueryCache().onOnline()
  await panel.getCurrentQuery().promise
  assert.deepEqual(requests, ['one', 'one', 'two', 'two'])
})

test('dismiss and undo refresh only one active notification page per summary change', async t => {
  const client = createQueryClient()
  const queryKey = ['notifications', 'one']
  const item = { id: 'a', kind: 'direct', target: 'peer', count: 2 }
  let visible = 2
  let pages = 0
  const feed = new QueryObserver(client, { queryKey, queryFn: async () => [{ ...item, visible }] })
  const options = data => ({
    ...panelQuery('one', summarize(data), true),
    queryFn: async () => ++pages,
  })
  const panel = new QueryObserver(client, options())
  const stop = panel.subscribe(() => {})
  const unsubscribe = feed.subscribe(({ data }) => panel.setOptions(options(data)))
  t.after(() => { unsubscribe(); stop(); client.clear() })
  await feed.getCurrentQuery().promise
  await panel.getCurrentQuery().promise
  assert.equal(pages, 1)
  for (const [next, expected] of [[1, 2], [0, 2], [1, 3], [1, 4]]) {
    visible = next
    await refreshNotices(client, 'one')
    await panel.getCurrentQuery().promise
    assert.equal(pages, expected)
  }
  await refreshNotices(client, 'two')
  assert.equal(pages, 4)
})
