import assert from 'node:assert/strict'
import { test } from 'node:test'
import { summarize } from '../src/features/desktop/notice-feed.ts'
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
