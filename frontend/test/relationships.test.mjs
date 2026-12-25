import assert from 'node:assert/strict'
import { test } from 'node:test'
import { indexRelationships } from '../src/features/friends/relationships.ts'

test('search actions use request ids for replies and prefer existing friendships', () => {
  const friend = { id: 'a' }
  const sent = { id: 'b' }
  const received = { id: 'c' }
  const index = indexRelationships({
    friends: [friend],
    sent: [{ person: sent }, { person: friend }],
    received: [{ person: received, id: 'request' }, { person: sent }],
  })
  assert.deepEqual(index.get('a'), { kind: 'friend' })
  assert.deepEqual(index.get('b'), { kind: 'sent' })
  assert.deepEqual(index.get('c'), { kind: 'received', requestId: 'request' })
  assert.equal(index.get('d'), undefined)
})
