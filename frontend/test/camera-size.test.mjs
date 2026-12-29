import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraRange, cameraShare, cameraWidth, speakerRange } from '../src/application/lounge/camera-size.ts'

test('camera limits allow larger tiles and leave room for touch controls', () => {
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390], [1280, 800]]) {
    const range = cameraRange(width, height)
    assert.ok(range.min < range.max)
    assert.ok(range.initial >= range.min && range.initial <= range.max)
    assert.equal(cameraWidth(range, cameraShare(range, 0)), range.min)
    assert.equal(cameraWidth(range, cameraShare(range, width * 2)), range.max)
    if (range.portrait) {
      assert.equal(range.min, 48)
      assert.equal(range.initial, 132)
      assert.ok(range.max + 74 <= .94 * width)
    } else {
      assert.ok(range.min <= 112)
      assert.ok(range.initial >= 200)
      assert.ok(range.max <= .42 * width)
    }
  }
  assert.equal(cameraRange(1280, 800).max, 400)
})

test('an explicit participant size carries across rotation and fullscreen in both directions', () => {
  const portrait = cameraRange(390, 844)
  const landscape = cameraRange(844, 390)
  assert.equal(cameraWidth(speakerRange), 23)
  assert.equal(cameraWidth(speakerRange, cameraShare(portrait, 20)), 0)
  assert.equal(cameraWidth(speakerRange, cameraShare(landscape, 800)), 100)
  const preference = cameraShare(portrait, 216)
  const full = cameraWidth(speakerRange, preference)
  const rotated = cameraWidth(landscape, cameraShare(speakerRange, full))
  assert.ok(Math.abs(cameraWidth(portrait, cameraShare(landscape, rotated)) - 216) < .01)
  assert.equal(cameraWidth(portrait, cameraShare(speakerRange, 100)), portrait.max)
})

test('phone cameras can shrink to a 48px thumbnail in either orientation without changing the default', () => {
  for (const [width, height] of [[390, 844], [844, 390]]) {
    const range = cameraRange(width, height, true)
    assert.equal(cameraWidth(range), 148)
    assert.equal(cameraWidth(range, cameraShare(range, 1)), 48)
  }
})
