import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paths } from '../scripts/flow-paths.mjs'
test('flow traversal covers cycles and alternate entries once per edge', () => {
  const state = (...names) => ({ edges: Object.fromEntries(names.map((n) => [n, () => {}])) })
  const graph = { rooms: state('room', 'chat'), room: state('rooms', 'chat'), chat: state('chat', 'rooms') }
  assert.deepEqual(
    paths(graph).map((p) => p.join('/')),
    [
      'rooms',
      'rooms/room',
      'rooms/room/rooms',
      'rooms/room/chat',
      'rooms/room/chat/chat',
      'rooms/room/chat/rooms',
      'rooms/chat',
    ],
  )
  assert.throws(() => paths({ ...graph, orphan: state() }), error => error.message.includes('Unreachable state orphan'))
  assert.throws(() => paths({ rooms: state('bad') }), error => error.message.includes('Unknown state bad'))
})
