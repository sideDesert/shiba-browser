import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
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

test('the CRT only reserves high-DPI backing storage for a live beam', async t => {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === './shutter-motor') return next('data:text/javascript,export const crtMs = 450', context)
      if (specifier === './glow-brush') return next(specifier + '.ts', context)
      return next(specifier, context)
    },
  })
  t.after(() => {
    hooks.deregister()
    delete globalThis.devicePixelRatio
    delete globalThis.getComputedStyle
    delete globalThis.document
  })
  const { phosphor } = await import('../src/application/service/crt.ts')
  const ctx = { scale: t.mock.fn(), translate: t.mock.fn(), drawImage: t.mock.fn(), clearRect: t.mock.fn() }
  const canvas = { clientWidth: 1280, clientHeight: 160, getContext: t.mock.fn(() => ctx) }
  globalThis.devicePixelRatio = 3
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#ffffff' })
  globalThis.document = { createElement: () => ({ getContext: () => null }) }

  const paint = phosphor(canvas)
  paint(100)
  paint(450)
  assert.equal(canvas.getContext.mock.callCount(), 0)
  paint(300)
  assert.equal(canvas.width, 2560)
  assert.equal(canvas.height, 320)
  assert.deepEqual(ctx.translate.mock.calls[0].arguments, [640, 80])
  assert.ok(ctx.drawImage.mock.callCount() > 0)
  paint(310)
  assert.equal(ctx.clearRect.mock.callCount(), 1)
  paint(450)
  assert.equal(canvas.width, 0)

  paint(290)
  assert.equal(canvas.width, 2560)
  canvas.clientWidth = 390
  const resized = phosphor(canvas)
  assert.equal(canvas.width, 0)
  resized(250)
  assert.equal(canvas.width, 780)
  resized(0)
  assert.equal(canvas.width, 0)
})
