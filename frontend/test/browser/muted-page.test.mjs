import assert from 'node:assert/strict'
import test from 'node:test'
import { webkit } from 'playwright-core'
import { testPage } from './fixture.mjs'

test('WebKit silences Web Audio and media playback across navigation', async t => {
  const page = await testPage(t, {}, webkit)
  for (const tag of ['audio', 'video']) {
    await page.goto('data:text/html,<' + tag + '></' + tag + '>')
    const result = await page.evaluate(async tag => {
      const context = new AudioContext()
      const output = context.destination
      const media = document.querySelector(tag)
      void media.play().catch(() => {})
      const initial = media.volume
      media.volume = 1
      await context.close()
      return [output.gain.value, initial, media.volume]
    }, tag)
    assert.deepEqual(result, [0, 0, 0])
  }
})
