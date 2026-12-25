import assert from 'node:assert/strict'
import test from 'node:test'
import { parseExpression } from '@babel/parser'
import postcss from 'postcss'
import { checkScreenStyles, screenUtilityViolation, screenViolation } from '../scripts/screen-lint.mjs'

function failures(css, file = 'src/application/service/settings.css') {
  const lines = []
  checkScreenStyles(file, postcss.parse(css), line => lines.push(line))
  return lines
}

test('screen controls cannot paint solid panels on hover or selection', () => {
  assert.deepEqual(failures('.preview {background: var(--amber)}'), [1])
  assert.deepEqual(failures("[data-variant='screen'] button:hover {background-color: yellow}",
    'src/components/ui/segmented-control.css'), [1])
  assert.deepEqual(failures('.preview {background: transparent; box-shadow: none}'), [])
})

test('screen artwork uses the matrix renderer', () => {
  function violation(source) {
    const element = parseExpression(source, { plugins: ['jsx'] }).openingElement
    return screenViolation(element) || element.attributes.map(screenViolation).find(Boolean)
  }
  assert.ok(violation('<img src={wallpaper} />'))
  assert.ok(violation('<div style={{ backgroundColor: color }} />'))
  assert.ok(violation('<rect fill="currentColor" />'))
  assert.equal(violation('<GlyphImage src={wallpaper} />'), undefined)
})

test('screen paint checks include Tailwind variants and masked artwork', () => {
  const check = (value, screen = true) => screenUtilityViolation({ type: 'StringLiteral', value }, screen)
  assert.ok(check('[&:hover]:[background:var(--amber)]'))
  assert.ok(check('data-[variant=screen]:bg-red-500', false))
  assert.equal(check('bg-transparent [box-shadow:none]'), undefined)
  assert.equal(check('[&>div]:[background:currentColor] [&>div]:[mask-mode:luminance]'), undefined)
})
