import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { loadRecording, playRecording } from '../src/shared/audio/recording.ts'

class BufferStub {
  constructor({ length, numberOfChannels, sampleRate }) {
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
    this.duration = length / sampleRate
  }
  getChannelData(channel) { return this.channels[channel] }
}

function install(t) {
  const audio = globalThis.AudioBuffer
  globalThis.AudioBuffer = BufferStub
  t.after(() => { globalThis.AudioBuffer = audio })
}

test('shutter clips decode once, preserving signed 24 kHz stereo samples', async t => {
  install(t)
  const read = t.mock.method(globalThis, 'fetch', path => Promise.resolve(new Response(readFileSync(path))))
  for (const name of ['shutter', 'return', 'crt-on']) {
    const clip = { url: 'src/application/service/' + name + '.pcm', sampleRate: 24000 }
    const bytes = readFileSync(clip.url)
    const pending = loadRecording(clip)
    assert.equal(pending, loadRecording(clip))
    const audio = await pending
    assert.equal(audio.duration, bytes.length / 96000)
    for (let i = 0; i < bytes.length; i += 2) {
      assert.equal(audio.getChannelData(i / 2 % 2)[Math.floor(i / 4)], bytes.readInt16LE(i) / 32768)
    }
  }
  assert.equal(read.mock.callCount(), 3)
})

test('delayed recordings respect offsets, end times and canceled transitions', async t => {
  install(t)
  const request = Promise.withResolvers()
  t.mock.method(globalThis, 'fetch', () => request.promise)
  const clip = { url: 'motor', sampleRate: 24000 }
  const calls = []
  const context = {
    state: 'running',
    currentTime: 0,
    createBufferSource: () => ({
      connect: output => calls.push(output),
      start: (when, offset) => calls.push([when, offset]),
      stop: time => calls.push(time),
    }),
  }
  const canceled = playRecording(context, clip, 'canceled', 0, () => true)
  const expired = playRecording(context, clip, 'expired', 0, () => true)
  const active = playRecording(context, clip, 'active', .45, () => true)
  let muted = false
  playRecording(context, clip, 'muted', 0, () => !muted)
  muted = true
  canceled.stop()
  expired.stop(.1)
  active.stop(.9)
  context.currentTime = .2
  request.resolve(new Response(new Uint8Array(96000)))
  await loadRecording(clip)
  assert.deepEqual(calls.slice(0, 2), ['active', [0, .65]])
  assert.ok(Math.abs(calls[2] - .9) < .001)
  active.stop()
  assert.equal(calls.at(-1), 0)
  context.currentTime = 2
  playRecording(context, clip, 'past end', 1.01, () => true)
  context.state = 'suspended'
  playRecording(context, clip, 'suspended', 0, () => true)
  await loadRecording(clip)
  assert.equal(calls.length, 4)
})

test('failed or truncated recordings can be loaded on the next attempt', async t => {
  install(t)
  const clip = { url: 'motor', sampleRate: 24000 }
  const responses = [new Response(null, { status: 503 }), new Response('bad'), new Response(new Uint8Array(4))]
  t.mock.method(globalThis, 'fetch', async () => responses.shift())
  await assert.rejects(loadRecording(clip), { message: 'Recording unavailable' })
  await assert.rejects(loadRecording(clip), { message: 'Incomplete stereo PCM16 frame' })
  await loadRecording(clip)
})
