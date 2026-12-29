import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { packStereoPcm16 } from '../scripts/pcm.ts'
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

    function rms(sound) {
      const samples = renderSound(context, sound).getChannelData(0)
      return Math.sqrt(samples.reduce((sum, sample) => sum + sample ** 2, 0) / samples.length)
    }
    const press = rms('latch')
    for (const motor of ['extend', 'traverse', 'retract']) {
      const relativeDb = 20 * Math.log10(rms(motor) / press)
      assert.ok(relativeDb >= -6 && relativeDb <= 0, `${motor} is ${relativeDb.toFixed(1)} dB relative to button press`)
    }
  })
}

test('packing inline effects preserves every signed sample and channel', () => {
  const files = globSync('src/**/*.pcm')
  assert.ok(files.length)
  for (const file of files) {
    const pcm = readFileSync(file)
    const context = {
      createBuffer(count, length, rate) {
        assert.equal(count, 2)
        assert.equal(length, pcm.length / 4)
        assert.equal(rate, 44100)
        const channels = [new Float32Array(length), new Float32Array(length)]
        return { length, getChannelData: index => channels[index] }
      },
    }
    const buffer = renderSound(context, { stereoPcm16Planes: packStereoPcm16(pcm), sampleRate: 44100 })
    for (let channel = 0; channel < 2; channel++) {
      const samples = buffer.getChannelData(channel)
      for (let frame = 0; frame < samples.length; frame++) {
        assert.equal(samples[frame], pcm.readInt16LE(frame * 4 + channel * 2) / 32768, file)
      }
    }
  }
  assert.throws(() => packStereoPcm16(new Uint8Array(2)), { message: 'Incomplete stereo PCM16 frame' })
})
