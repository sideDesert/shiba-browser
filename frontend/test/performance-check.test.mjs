import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPerformanceCheck } from '../src/application/service/performance-check.ts'
import { samplePerformance } from '../src/application/service/performance-sample.ts'

function device() {
  let time = 100
  const observers = new Map()
  const callbacks = new Map()
  const video = { getVideoPlaybackQuality: () => ({ totalVideoFrames: time, droppedVideoFrames: time > 120 ? 2 : 0 }) }
  const document = Object.assign(new EventTarget(), { hidden: false, getElementsByTagName: () => [video] })
  const host = Object.assign(new EventTarget(), {
    document, devicePixelRatio: 1.25, innerWidth: 1280, innerHeight: 800,
    performance: { now: () => time, memory: { usedJSHeapSize: 2097152 } },
    requestAnimationFrame: callback => callbacks.set('frame', callback),
    cancelAnimationFrame: () => callbacks.delete('frame'),
    setTimeout: (callback, duration) => {
      assert.equal(duration, 30000)
      callbacks.set('timeout', callback)
    },
    clearTimeout: () => callbacks.delete('timeout'),
    setInterval: callback => callbacks.set('video', callback),
    clearInterval: () => callbacks.delete('video'),
    PerformanceObserver: class {
      static supportedEntryTypes = ['longtask', 'event', 'resource']
      observe({ type }) {
        this.type = type
        observers.set(type, [])
      }
      takeRecords() { return observers.get(this.type) }
      disconnect() { observers.delete(this.type) }
    },
  })
  return {
    host, callbacks, observers,
    frame(now) {
      time = now
      callbacks.get('frame')()
    },
    clean() {
      assert.equal(observers.size, 0)
      assert.equal(callbacks.size, 0)
    },
  }
}

test('local check exports aggregate numbers only and drops pre-sample events', () => {
  const { host, observers, frame, clean } = device()
  const reports = []
  const { finish } = samplePerformance(lines => reports.push(lines), host)
  frame(116)
  frame(240)
  host.performance.memory.usedJSHeapSize *= 2
  observers.get('event').push(
    { name: 'input', startTime: 50, duration: 400 },
    { name: 'keydown', startTime: 111, duration: 80, processingStart: 129, get target() { assert.fail('read key target') } },
  )
  observers.get('longtask').push({ startTime: 115, duration: 78 })
  observers.get('resource').push({ startTime: 125, transferSize: 2048, responseStatus: 502, get name() { assert.fail('read URL') } })
  finish()
  finish()
  clean()
  assert.deepEqual(reports, [[
    'SAMPLE 140 MS', 'DISPLAY 1.6 MP AT 1.25X', 'FRAME GAP P95 124 MS', 'MAX FRAME GAP 124 MS',
    'MAX INPUT 80 MS', 'MAX INPUT DELAY 18 MS', 'LONG TASKS 1 / MAX 78 MS', 'JS HEAP 2 TO 4 MIB',
    'REQUESTS 1 / 2 KIB', 'HTTP ERRORS 1 OF 1', 'VIDEO DROPS 2 OF 140',
  ]])
})

test('hidden tab, timeout and discard release callbacks including on unsupported browsers', () => {
  for (const action of ['hidden', 'timeout', 'discard']) {
    const { host, callbacks, clean, frame } = device()
    delete host.PerformanceObserver
    delete host.performance.memory
    const reports = []
    const { cancel } = samplePerformance(lines => reports.push(lines), host)
    frame(150)
    if (action === 'timeout') callbacks.get('timeout')()
    if (action === 'discard') cancel()
    host.document.hidden = true
    host.document.dispatchEvent(new Event('visibilitychange'))
    host.dispatchEvent(new Event('pagehide'))
    clean()
    assert.equal(reports.length, action === 'discard' ? 0 : 1)
    for (const lines of reports) {
      assert.ok(lines.includes('MAX INPUT UNAVAILABLE'))
      assert.ok(!lines.some(line => line.includes('HEAP')))
    }
  }
})

test('dormant check does no work, coalesces starts, and refuses late work after clearing', async t => {
  const { host, clean, frame } = device()
  globalThis.document = host.document
  t.after(() => { delete globalThis.document })
  const pending = Promise.withResolvers()
  let loads = 0
  const check = createPerformanceCheck(async () => {
    loads++
    if (loads === 1) throw Error('temporary failure')
    if (loads === 2) await pending.promise
    return { samplePerformance: done => samplePerformance(done, host) }
  })
  assert.equal(check.read(), 'ready')
  assert.equal(loads, 0)
  await check.start()
  assert.equal(check.read(), 'failed')
  const stale = check.start()
  assert.equal(check.read(), 'loading')
  check.clear()
  await Promise.all([check.start(), check.start()])
  pending.resolve()
  await stale
  assert.equal(loads, 3)
  assert.equal(check.read(), 'running')
  frame(116)
  check.stop()
  assert.equal(check.read()[0], 'SAMPLE 16 MS')
  clean()
  check.clear()
  await check.start()
  check.clear()
  assert.equal(check.read(), 'ready')
  clean()
})

test('voice checks count only in-window microphone deltas and ignore delayed or unavailable statistics', async () => {
  const { host, callbacks, clean, frame } = device()
  const audio = []
  const first = Promise.withResolvers()
  const reports = []
  const reads = []
  const row = (packetsReceived, packetsLost, concealmentEvents, jitter) => ({
    type: 'inbound-rtp', kind: 'audio', packetsReceived, packetsLost, concealmentEvents, jitter,
    get id() { assert.fail('read receiver identity') },
    get totalAudioEnergy() { assert.fail('read audio energy') },
  })
  const late = Promise.withResolvers()
  const samples = [
    first.promise, [row(110, 4, 5, .015)], new Error('receiver closed'),
    [row(2, 0, 0, .99)], [row(20, 1, 1, .004)], late.promise,
  ]
  audio.push({ voice: true, track: { async getRTCStatsReport() {
    reads.push(1)
    const sample = samples.shift()
    if (sample instanceof Error) throw sample
    return sample
  } } })
  const calls = new Set([() => ({ audio, cameras: [] })])
  const { finish } = samplePerformance(lines => reports.push(lines), host, calls)
  callbacks.get('video')()
  assert.equal(reads.length, 1)
  first.resolve([row(100, 2, 3, .1)])
  await new Promise(resolve => setImmediate(resolve))
  for (let i = 0; i < 5; i++) {
    frame(1100 + 1000 * i)
    callbacks.get('video')()
    await new Promise(resolve => setImmediate(resolve))
  }
  finish()
  late.resolve([row(70, 99, 20, .7)])
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reports.length, 1)
  assert.deepEqual(reports[0].filter(line => line.startsWith('VOICE')), [
    'VOICE LOST 3 OF 31', 'VOICE JITTER MAX 15 MS', 'VOICE CONCEALMENTS 3', 'VOICE LAST EVENT BY 4 S',
  ])
  clean()
})

const settle = () => new Promise(resolve => setImmediate(resolve))

test('call diagnostics separate voice, program, preview-independent simulcast send and remote decode', async () => {
  const { host, callbacks, clean, frame } = device()
  const data = []
  let tick = 0
  const track = (isLocal, kind, layers) => ({
    isLocal,
    get name() { assert.fail('read media name') },
    async getRTCStatsReport() {
      return layers.map(layer => ({
        type: isLocal ? 'outbound-rtp' : 'inbound-rtp', kind, ...layer(tick),
        get id() { assert.fail('read row ID') },
        get trackIdentifier() { assert.fail('read track identity') },
        get audioLevel() { assert.fail('read audio level') },
      }))
    },
  })
  const voice = track(false, 'audio', [n => ({
    packetsReceived: 100 + 45 * n, packetsLost: n, concealmentEvents: n, concealedSamples: 500 + 300 * n, jitter: .01,
  })])
  const program = track(false, 'audio', [n => ({
    packetsReceived: 90 + 50 * n, packetsLost: 0, concealmentEvents: 0, concealedSamples: 0, jitter: .002,
  })])
  const local = track(true, 'video', [
    n => ({ framesSent: 10 * n, framesEncoded: 10 * n, totalEncodeTime: .02 * n, framesPerSecond: 10, frameWidth: 320, qualityLimitationReason: 'cpu' }),
    n => ({ framesSent: 5 * n, framesEncoded: 5 * n, totalEncodeTime: .04 * n, framesPerSecond: 5, frameWidth: 640, qualityLimitationReason: 'none' }),
    () => ({ framesSent: 10, framesEncoded: 10, totalEncodeTime: .1, framesPerSecond: 0, frameWidth: 1280, qualityLimitationReason: 'none' }),
  ])
  const camera = track(false, 'video', [n => ({
    framesDecoded: 10 * n, framesDropped: 1, totalDecodeTime: .02 * n, frameWidth: 320, framesPerSecond: 10,
  })])
  const screen = track(false, 'video', [n => ({
    framesDecoded: 25 * n, framesDropped: 2 * n, totalDecodeTime: .15 * n, frameWidth: 1920, framesPerSecond: 25,
  })])
  const calls = new Set([() => ({
    cameras: [{ video: local }, { video: camera }, { video: camera }], video: screen,
    audio: [{ track: voice, voice: true }, { track: program, voice: false }],
  })])
  const run = samplePerformance(lines => data.push(...lines), host, calls)
  await settle()
  for (tick = 1; tick <= 2; tick++) {
    frame(tick * 1000 + 100)
    callbacks.get('video')()
    await settle()
  }
  run.finish()
  clean()
  assert.deepEqual(data.slice(data.indexOf('VOICE LOST 2 OF 92')), [
    'VOICE LOST 2 OF 92', 'VOICE JITTER MAX 10 MS', 'VOICE CONCEALMENTS 2', 'VOICE CONCEALED SAMPLES 600', 'VOICE LAST EVENT BY 2 S',
    'PROGRAM LOST 0 OF 100', 'PROGRAM JITTER MAX 2 MS', 'PROGRAM CONCEALMENTS 0', 'PROGRAM CONCEALED SAMPLES 0',
    'CAMERA SENT 30', 'CAMERA ENCODE MAX 640 PX', 'CAMERA ENCODE AVG 4 MS', 'CAMERA CPU LIMIT 2 OF 2', 'CAMERA NET LIMIT 0 OF 2',
    'CAMERA DECODED 20', 'CAMERA DROPS 0', 'CAMERA DECODE MAX 320 PX', 'CAMERA DECODE AVG 2 MS',
    'SCREEN DECODED 50', 'SCREEN DROPS 4', 'SCREEN DECODE MAX 1920 PX', 'SCREEN DECODE AVG 6 MS',
  ])
  assert.ok(data.every(line => [...line].every(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ./'.includes(c))))
})

test('audio diagnostics distinguish silent concealment, buffering and a shared playout device', async () => {
  const { host, callbacks, clean } = device()
  const data = []
  let tick = 0
  const receiver = () => ({
    isLocal: false,
    async getRTCStatsReport() {
      return [
        { type: 'inbound-rtp', kind: 'audio', packetsReceived: 50 * tick, concealedSamples: 480 * tick,
          silentConcealedSamples: 120 * tick, jitterBufferDelay: 7200 * tick, jitterBufferEmittedCount: 48000 * tick },
        { type: 'media-playout', synthesizedSamplesDuration: .3 + .01 * tick, get id() { assert.fail('device identity') } },
      ]
    },
  })
  const audio = [true, false, true].map(voice => ({ track: receiver(), voice }))
  const calls = new Set([() => ({ cameras: [], audio })])
  const run = samplePerformance(lines => data.push(...lines), host, calls)
  await settle()
  tick++
  callbacks.get('video')()
  await settle()
  run.finish()
  clean()
  assert.ok(data.includes('VOICE CONCEALED SAMPLES 960'))
  assert.ok(data.includes('VOICE SILENT CONCEALED SAMPLES 240'))
  assert.ok(data.includes('PROGRAM SILENT CONCEALED SAMPLES 120'))
  assert.ok(data.includes('VOICE BUFFER AVG 150 MS'))
  assert.ok(data.includes('PROGRAM BUFFER AVG 150 MS'))
  assert.deepEqual(data.filter(line => line.startsWith('PLAYOUT')), ['PLAYOUT FILL 10 MS'])
})

test('call diagnostics skip late media after replacement, leave and unmount', async () => {
  const { host, callbacks, clean } = device()
  const calls = new Set()
  const data = []
  const run = samplePerformance(lines => data.push(...lines), host, calls)
  for (const end of ['replace', 'leave', 'unmount']) {
    const delayed = Promise.withResolvers()
    let reads = 0
    const state = { audio: [], cameras: [], video: {
      async getRTCStatsReport() {
        return ++reads === 1 ? [{ type: 'inbound-rtp', kind: 'video', framesDecoded: 42 }] : delayed.promise
      },
    } }
    const current = () => state
    calls.add(current)
    callbacks.get('video')()
    await settle()
    callbacks.get('video')()
    if (end === 'replace') state.video = { async getRTCStatsReport() {} }
    if (end === 'leave') state.video = undefined
    if (end === 'unmount') calls.delete(current)
    delayed.resolve([{ type: 'inbound-rtp', kind: 'video', framesDecoded: 96 }])
    await settle()
    calls.clear()
  }
  run.finish()
  clean()
  assert.ok(!data.some(line => line.startsWith('SCREEN')))
})

test('large calls bound track polling, preserve program coverage and disclose partial results', async () => {
  const { host, clean, callbacks } = device()
  let count = 0
  const audio = Array.from({ length: 50 }, () => ({
    voice: true, track: { async getRTCStatsReport() { count++ } },
  }))
  audio.push({ voice: false, track: { async getRTCStatsReport() {
    return [{ type: 'inbound-rtp', kind: 'audio', packetsReceived: ++count, packetsLost: 0 }]
  } } })
  const data = []
  const run = samplePerformance(lines => data.push(...lines), host, new Set([() => ({ audio, cameras: [] })]))
  await settle()
  callbacks.get('video')()
  await settle()
  run.finish()
  clean()
  assert.equal(count, 20)
  assert.ok(data.includes('PROGRAM LOST 0 OF 10'))
  assert.ok(data.includes('CALL TRACK SAMPLE LIMITED'))
})

test('a 25-person sample covers later microphones and cameras without displacing shared tracks', async () => {
  const { host, callbacks, frame, clean } = device()
  const data = []
  let tick = 0
  let observed
  const reads = []
  function track(stats, isLocal = false) {
    return {
      isLocal, polls: 0,
      async getRTCStatsReport() {
        reads.push(this)
        this.polls++
        return stats()
      },
    }
  }
  const audio = Array.from({ length: 24 }, (_, index) => ({
    voice: true,
    track: track(() => {
      const event = index === 23 && tick >= 14
      if (event) observed ??= tick
      return [
        { type: 'inbound-rtp', kind: 'audio', packetsReceived: 50 * tick, concealmentEvents: event ? 1 : 0 },
        { type: 'media-playout', synthesizedSamplesDuration: tick / 1000 },
      ]
    }),
  }))
  const program = track(() => [{ type: 'inbound-rtp', kind: 'audio', packetsReceived: tick, packetsLost: 0 }])
  audio.unshift({ track: program, voice: false })
  const cameras = Array.from({ length: 25 }, (_, index) => ({
    video: index === 0
      ? track(() => [{ type: 'outbound-rtp', kind: 'video', framesSent: tick }], true)
      : track(() => [{ type: 'inbound-rtp', kind: 'video', framesDecoded: tick, framesDropped: index === 24 && tick >= 14 ? 3 : 0 }]),
  }))
  const video = track(() => [{ type: 'inbound-rtp', kind: 'video', framesDecoded: tick * 2 }])
  const run = samplePerformance(lines => data.push(...lines), host, new Set([() => ({ video, audio, cameras })]))
  for (; tick < 30; tick++) {
    if (tick) {
      reads.length = 0
      frame(100 + tick * 1000)
      callbacks.get('video')()
    }
    await settle()
    assert.equal(reads.length, 10)
    assert.equal(new Set(reads).size, 10)
    for (const fixed of [video, program, audio[1].track, cameras[0].video]) assert.ok(reads.includes(fixed))
  }
  run.finish()
  clean()
  assert.ok(audio.every(item => item.track.polls >= 2))
  assert.ok(cameras.every(item => item.video.polls >= 2))
  assert.ok(data.includes('VOICE CONCEALMENTS 1'))
  assert.ok(data.includes('VOICE LAST EVENT BY ' + observed + ' S'))
  assert.ok(data.includes('CAMERA DROPS 3'))
  assert.ok(data.includes('PLAYOUT FILL 29 MS'))
  assert.ok(data.includes('PROGRAM LOST 0 OF 29'))
  assert.ok(data.includes('CAMERA SENT 29'))
  assert.ok(data.includes('SCREEN DECODED 58'))
  assert.ok(data.includes('CALL TRACK SAMPLE LIMITED'))
})

test('changing voice order during rotation cannot double-count the shared output device', async () => {
  const { host, callbacks, clean } = device()
  let tick = 0
  const voices = Array.from({ length: 30 }, () => ({
    voice: true,
    track: { async getRTCStatsReport() {
      return [
        { type: 'inbound-rtp', kind: 'audio', packetsReceived: 50 * tick },
        { type: 'media-playout', synthesizedSamplesDuration: tick / 1000 },
      ]
    } },
  }))
  const state = { audio: voices, cameras: [] }
  const data = []
  const run = samplePerformance(lines => data.push(...lines), host, new Set([() => state]))
  await settle()
  for (tick = 1; tick <= 4; tick++) {
    state.audio = tick < 3 ? [...voices.slice(1), voices[0]] : voices
    callbacks.get('video')()
    await settle()
  }
  run.finish()
  clean()
  assert.deepEqual(data.filter(line => line.startsWith('PLAYOUT')), ['PLAYOUT FILL 2 MS'])
})

test('mute resets the baseline and a late concealment uses report arrival time', async () => {
  const { host, callbacks, frame, clean } = device()
  const data = []
  const late = Promise.withResolvers()
  const row = (packetsReceived, concealmentEvents) => [{ type: 'inbound-rtp', kind: 'audio', packetsReceived, packetsLost: 0, concealmentEvents }]
  const samples = [row(10, 1), row(90, 8), late.promise]
  const mic = { voice: true, track: { async getRTCStatsReport() { return samples.shift() } } }
  const state = { audio: [mic], cameras: [] }
  const run = samplePerformance(lines => data.push(...lines), host, new Set([() => state]))
  await settle()
  state.audio = []
  callbacks.get('video')()
  state.audio = [mic]
  callbacks.get('video')()
  await settle()
  frame(3100)
  callbacks.get('video')()
  frame(3450)
  late.resolve(row(106, 9))
  await settle()
  run.finish()
  clean()
  assert.ok(data.includes('VOICE LOST 0 OF 16'))
  assert.ok(data.includes('VOICE CONCEALMENTS 1'))
  assert.ok(data.includes('VOICE LAST EVENT BY 4 S'))
})
