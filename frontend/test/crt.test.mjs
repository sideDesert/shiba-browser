import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseSource, visitNodes } from '../scripts/syntax.mjs'

test('the CRT beam moves and clips with the shutter, independently of the collapsing face', () => {
  const source = readFileSync(new URL('../src/application/service/service.tsx', import.meta.url), 'utf8')
  const { program } = parseSource(source)
  const layers = new Map()
  visitNodes(program, node => {
    if (node.type !== 'JSXElement') return
    const ref = node.openingElement.attributes.find(attr => attr.name && attr.name.name === 'ref')
    if (ref) layers.set(ref.value.expression.name, node)
  })
  const shutter = layers.get('shutter')
  const beam = layers.get('phosphorCanvas')
  assert.equal(beam.openingElement.name.name, 'canvas')
  assert.ok(shutter.children.includes(beam), 'the glow must be a direct child of the sliding panel')
  const classes = shutter.openingElement.attributes.find(attr => attr.name && attr.name.name === 'className')
  assert.ok(classes.value.value.split(' ').includes('overflow-clip'))
})
