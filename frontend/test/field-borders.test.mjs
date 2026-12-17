import { test } from 'node:test'
import assert from 'node:assert/strict'
import postcss from 'postcss'
import { inspectBorders } from '../scripts/field-borders.mjs'
const inspect = (css) => inspectBorders(postcss.parse(css), 'test.css')
test('field shells share the theme border and embedded controls may reset it', () => {
  assert.deepEqual(
    inspect(`
 [data-shiba-field]{border:1px solid var(--rim)}
 .shiba-input-action{border:0.0625rem solid var(--field-border)}
 :is(.shiba-search, .shiba-input-action):focus-within{--field-border:var(--field-focus)}
 .shiba-search [data-slot="input"]{border:0;box-shadow:none}
 .shiba-input-action > :is(input, textarea):focus{outline:none}
 .shiba-input-action > .room-chat-send:focus-visible{outline-color:currentColor}
 .shiba-search-clear:focus-visible{outline:2px solid red}
 `),
    [],
  )
})
test('detects local width, token, outline gap and extra shadow overrides', () => {
  const findings = inspect(`.dialog .shiba-search:focus-within{border-width:2px;--field-border:var(--accent)}
 [data-shiba-field]:focus-visible{outline:2px solid orange;outline-offset:2px}
 .shiba-input-action:focus-within{box-shadow:0 0 0 1px red}
 textarea:focus{border-color:#fff}`)
  assert.deepEqual(
    findings.map((f) => f.rule),
    [
      'field.border-width',
      'field.--field-border',
      'field.outline',
      'field.outline-offset',
      'field.box-shadow',
      'field.border-color',
    ],
  )
  assert.equal(findings[3].source, 'test.css:2')
})

test('nested selector lists keep the focused surface distinct from actions inside it', () => {
  const findings = inspect(`
    :is(.shiba-search, .shiba-input-action):focus-within { border-inline-end-width: 2px }
    .shiba-search:has(.shiba-search-clear) [data-slot=input] { border: 0 }
    .shiba-input-action > :is(input, textarea):focus { box-shadow: 0 0 0 1px orange }
    .shiba-search > button:focus-visible { outline: 2px solid red }
  `)
  assert.deepEqual(
    findings.map((f) => f.rule),
    ['field.border-inline-end-width', 'field.box-shadow'],
  )
})
