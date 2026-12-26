import assert from 'node:assert/strict'
import { test } from 'node:test'
import { prepareMessage, validateDraft } from '../src/features/rooms/chat/outgoing.ts'

const draft = {
  draft: '  @Pat hi  ',
  delivery: 'idle',
  mentions: [{ userId: 'pat', name: 'Pat', start: 2 }],
  reply: { id: 'previous' },
}

test('composer and send enforce the same trimmed UTF-8 limit', () => {
  for (const text of ['a'.repeat(4000), '二'.repeat(1333) + 'a', '🙂'.repeat(1000)]) {
    const valid = { ...draft, draft: ' ' + text + ' ', mentions: [] }
    assert.equal(prepareMessage(valid).content, text)
    const invalid = { ...valid, draft: text + 'x' }
    assert.equal(validateDraft(invalid).tooLong, true)
    assert.equal(prepareMessage(invalid), undefined)
  }
  assert.equal(prepareMessage({ ...draft, draft: '  ' }), undefined)
})

test('retry rebases mentions without mutating the draft and blocks duplicate sends', () => {
  assert.equal(prepareMessage({ ...draft, delivery: 'sending' }), undefined)
  const outgoing = prepareMessage({ ...draft, delivery: { error: 'offline' } })
  assert.equal(outgoing.content, '@Pat hi')
  assert.equal(outgoing.context.replyToId, 'previous')
  assert.equal(outgoing.context.mentions[0].start, 0)
  assert.equal(draft.mentions[0].start, 2)
})

test('acknowledgement clears only the submitted draft and reply', () => {
  const { acknowledge } = prepareMessage(draft)
  const pending = { ...draft, delivery: 'sending' }
  assert.deepEqual(acknowledge(pending), { draft: '', mentions: [], reply: undefined, delivery: 'idle' })
  assert.deepEqual(acknowledge({ ...pending, draft: 'next', reply: { id: 'next' } }), { delivery: 'idle' })
  assert.deepEqual(acknowledge({ ...pending, mentions: [] }), { delivery: 'idle', reply: undefined })
})

test('image-only drafts are sendable and the wire marker counts toward the UTF-8 limit', () => {
  const empty = { draft: '  ', mentions: [], delivery: 'idle' }
  assert.equal(validateDraft(empty, true).canSend, true)
  assert.equal(prepareMessage(empty, true).content, '')
  const full = { ...empty, draft: '  ' + '🙂'.repeat(988) + 'abc  ' }
  assert.equal(validateDraft(full, true).canSend, true)
  const over = { ...full, draft: full.draft.trim() + 'd' }
  assert.equal(validateDraft(over, true).tooLong, true)
  assert.equal(prepareMessage(over, true), undefined)
  assert.equal(validateDraft(over).canSend, true)
})
