import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderSound } from '../src/shared/audio/rain-garden.ts'

for (const sampleRate of [44100, 48000]) {
  test('Rain Garden cue lengths and levels at ' + sampleRate + ' Hz', () => {
    const context = {
      sampleRate,
      createBuffer(channels, length, rate) {
        assert.equal(channels, 1)
        assert.equal(rate, sampleRate)
        const samples = new Float32Array(length)
        return { getChannelData: () => samples }
      },
    }
    const durations = { message: 265, invite: 734, remote: 500, join: 505, leave: 435 }
    for (const [event, duration] of Object.entries(durations)) {
      const samples = renderSound(context, event).getChannelData(0)
      const peak = Math.max(...samples.map(Math.abs))
      assert.ok(peak > .01 && peak < .1, event)
      assert.equal(Math.round(samples.findLastIndex(value => value !== 0) * 1000 / sampleRate), duration, event)
    }
  })
}
