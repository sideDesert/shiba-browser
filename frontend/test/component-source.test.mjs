import assert from 'node:assert/strict'
import { test } from 'node:test'
import { controlClasses, reviewDeclaration, slugify } from '../scripts/component-source.mjs'

test('source indexing identifies shared tokens without duplicating or matching unrelated names', () => {
  assert.deepEqual(
    [...controlClasses('className="shiba-field desk-panel shiba-field" data-shiba-field .settings-nav')],
    ['shiba-field', 'desk-panel', 'settings-nav'],
  )
  assert.equal(slugify('Room 2 / Account'), 'room-2-account')
})

test('static review still detects hardcoded radii, border colors and negative offsets', () => {
  for (const [prop, value] of [
    ['border-radius', '.5rem'],
    ['border-top-left-radius', '3px'],
    ['border', '1px solid #aBC'],
    ['border-color', '#112233ee'],
    ['translate', '0 -1px'],
    ['margin-block', 'calc(-2px + 1rem)'],
  ])
    assert.ok(reviewDeclaration({ prop, value }), prop)
  for (const [prop, value] of [
    ['border-radius', '0px'],
    ['border-radius', 'var(--radius-md)'],
    ['border', '1px solid var(--rim)'],
    ['margin-inline', '1px'],
    ['translate', 'var(--offset)'],
  ])
    assert.equal(reviewDeclaration({ prop, value }), false)
})
