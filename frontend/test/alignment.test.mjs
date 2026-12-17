import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import sharp from 'sharp'
import { measure, inkBounds, compareCrop } from '../scripts/alignment.mjs'

test('aligned button boxes cannot mask shifted icon strokes', () => {
  const blank = { info: { width: 12, height: 8, channels: 3 }, data: Buffer.alloc(12 * 8 * 3) }
  const image = { ...blank, data: Buffer.from(blank.data) }
  for (const x of [2, 3, 4, 5, 11]) image.data[(12 * 3 + x) * 3] = 255
  const icon = inkBounds(image, blank, { x: 0, y: 0, right: 5, bottom: 4 }, 2)
  assert.equal(icon.cx, 2)
  const [center, ink] = measure({ cancel: { cx: 3 }, send: { cx: 3 }, icon }, [
    ['cancel.cx', 'send.cx'],
    ['icon.cx', 'send.cx', 0.5],
  ])
  assert.ok(center.pass)
  assert.equal(ink.pass, false)
  assert.equal(ink.delta, -1)
  assert.throws(() => inkBounds(blank, blank, { x: 0, y: 0, right: 5, bottom: 4 }, 2), error => error.message.includes('No visible'))
  assert.throws(() => measure({}, [['missing.cx', 0]]), error => error.message.includes('Missing measurement'))
})

test('compare only corresponding pixels and flag dimension changes', async (t) => {
  const dir = await mkdtemp(tmpdir() + '/shiba-diff-')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const frame = (width, background) =>
    sharp({ create: { width, height: 2, channels: 3, background } })
      .png()
      .toBuffer()
  const a = await frame(2, 'black'),
    b = await frame(2, 'white')
  assert.equal((await compareCrop(a, a)).changed, 0)
  assert.equal((await compareCrop(a, b, dir + '/diff.png')).changed, 4)
  assert.equal((await compareCrop(a, await frame(3, 'black'))).resized, true)
})
