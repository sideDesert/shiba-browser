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
  const { host, callbacks, clean } = device()
  const mic = {}, shared = {}
  const lookup = new WeakMap()
  const elements = host.document.getElementsByTagName
  host.document.getElementsByTagName = tag => tag === 'audio' ? [mic, shared] : elements(tag)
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
  lookup.set(mic, { async getRTCStatsReport() {
    reads.push(1)
    const sample = samples.shift()
    if (sample instanceof Error) throw sample
    return sample
  } })
  const { finish } = samplePerformance(lines => reports.push(lines), host, lookup)
  callbacks.get('video')()
  assert.equal(reads.length, 1)
  first.resolve([row(100, 2, 3, .1)])
  await new Promise(resolve => setImmediate(resolve))
  for (let i = 0; i < 5; i++) {
    callbacks.get('video')()
    await new Promise(resolve => setImmediate(resolve))
  }
  finish()
  late.resolve([row(70, 99, 20, .7)])
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reports.length, 1)
  assert.deepEqual(reports[0].filter(line => line.startsWith('VOICE')), [
    'VOICE LOST 3 OF 31', 'VOICE JITTER MAX 15 MS', 'VOICE CONCEALMENTS 3',
  ])
  clean()
})
