import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mentionTerm, moveMentions } from '../src/features/rooms/chat/mentions.ts'

test('mention suggestions start at whitespace and stop at the caret', () => {
  for (const [text, term] of [
    ['@', ''],
    ['a@b', undefined],
    ['@one@two', undefined],
    ['@one @二', '二'],
    ['Hi\u00a0@Ana María', 'Ana María'],
    ['@a\nb', undefined],
    ['\n@M', 'M'],
  ])
    assert.equal(mentionTerm(text, text.length), term)
  assert.equal(mentionTerm('hi @Mi later', 6), 'Mi')
  assert.equal(mentionTerm('@Mi', -1), undefined)
})

test('mention boundaries preserve UTF-16 offsets and recognize Unicode letters and numbers', () => {
  const tag = { userId: 'mika', name: 'Mika', start: 0 }
  const original = '@Mika'
  for (const suffix of ['_', 'é', 'あ', '٥', 'Ⅳ', '²']) {
    assert.deepEqual(moveMentions(original, original + suffix, [tag]), [])
  }
  for (const suffix of [' ', '.', '!', '🙂']) {
    assert.deepEqual(moveMentions(original, original + suffix, [tag]), [tag])
  }
  assert.deepEqual(moveMentions(original, '🙂 ' + original, [tag]), [{ ...tag, start: 3 }])
  assert.deepEqual(moveMentions(original, 'x' + original, [tag]), [])
})
