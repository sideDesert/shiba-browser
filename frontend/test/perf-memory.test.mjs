import assert from 'node:assert/strict'
import test from 'node:test'
import { linuxBytes, observeMemory, processMemory, recordPeak, surfaceEstimates, windowsBytes } from '../scripts/perf/memory.mjs'

test('Linux samples distinguish resident, proportional and private pages in bytes', () => {
  const status = 'VmSize: 50000 kB\nVmRSS:\t 900 kB\n'
  const rollup = 'Rss: 901 kB\nPss: 53 kB\nPss_Anon: 12 kB\nSwap: 21 kB\nSwapPss: 7 kB\nPrivate_Dirty: 30 kB\nPrivate_Clean: 0 kB\n'
  assert.deepEqual(linuxBytes(status, rollup), { rssBytes: 900 * 1024, pssBytes: 53 * 1024, swapPssBytes: 7 * 1024, privateBytes: 30 * 1024 })
  assert.equal(linuxBytes('', rollup).rssBytes, 901 * 1024)
  assert.equal(linuxBytes('', 'SwapPss: 0 kB').swapPssBytes, 0)
  assert.equal(linuxBytes('', 'Swap: 21 kB').swapPssBytes, null)
  assert.deepEqual(linuxBytes(status), { rssBytes: 900 * 1024, pssBytes: null, swapPssBytes: null, privateBytes: null })
  assert.deepEqual(linuxBytes('', 'Private_Clean: 2 kB'), { rssBytes: null, pssBytes: null, swapPssBytes: null, privateBytes: null })
})

test('Windows working sets and committed bytes remain distinct, without estimating PSS', () => {
  const result = windowsBytes('123,5678,12345|456,0,8589934592|bad')
  assert.deepEqual(result.get(123), { rssBytes: 5678, pssBytes: null, swapPssBytes: null, privateBytes: 12345 })
  assert.deepEqual(result.get(456), { rssBytes: 0, pssBytes: null, swapPssBytes: null, privateBytes: 8589934592 })
  assert.equal(result.size, 2)
  assert.equal(windowsBytes('').size, 0)
})

const processes = [
  { id: 7, type: 'browser' }, { id: 8, type: 'renderer' }, { id: 9, type: 'renderer' },
  { id: 10, type: 'GPU' }, { id: 11, type: 'utility' }, { id: 8, type: 'renderer' },
  { id: -1, type: 'renderer' }, { id: 'invalid', type: 'utility' },
]

test('one entry per process and complete coverage per metric, including process exits', async () => {
  const groups = await processMemory(processes, async (ids, detail) => {
    assert.deepEqual(ids, [7, 8, 9, 10, 11])
    assert.equal(detail, true)
    return new Map(ids.map(id => [id, { rssBytes: id, privateBytes: id * 2, pssBytes: id === 10 ? null : id, swapPssBytes: id === 11 ? null : 2 }]))
  }, true)
  assert.deepEqual(groups.total, { processes: 5, rssBytes: 45, pssBytes: null, swapPssBytes: null, pssWithSwapBytes: null, privateBytes: 90 })
  assert.deepEqual(groups.renderer, { processes: 2, rssBytes: 17, pssBytes: 17, swapPssBytes: 4, pssWithSwapBytes: 21, privateBytes: 34 })
  assert.equal(groups.gpu.rssBytes, 10)
  assert.equal(groups.gpu.pssWithSwapBytes, null)
  assert.equal(groups.other.pssWithSwapBytes, null)
  assert.equal(groups.other.rssBytes, 11)
  const missing = await processMemory(processes, async () => new Map([[7, { rssBytes: 8 }]]))
  assert.equal(missing.total.rssBytes, null)
  assert.equal(missing.browser.rssBytes, 8)
  assert.equal(missing.renderer.rssBytes, null)
})

test('peak of simultaneous samples excludes incomplete totals and never sums unrelated peaks', async () => {
  const snapshot = async values => processMemory(processes, async ids => new Map(ids.map((id, i) => [id, { rssBytes: values[i] }])))
  const first = await snapshot([10, 50, 20, 10, 10])
  const peak = { polls: 0, ...Object.fromEntries(Object.keys(first).map(key => [key, { rssBytes: null, samples: 0 }])) }
  recordPeak(peak, first)
  recordPeak(peak, await snapshot([10, 10, 20, 80, 10]))
  recordPeak(peak, await snapshot([10, 90, 20, null, 10]))
  recordPeak(peak, null)
  assert.equal(peak.polls, 4)
  assert.deepEqual(peak.total, { rssBytes: 130, samples: 2 })
  assert.deepEqual(peak.renderer, { rssBytes: 110, samples: 3 })
  assert.deepEqual(peak.gpu, { rssBytes: 80, samples: 2 })
})

test('surface estimates count image URLs once and use canvas backing dimensions', t => {
  const previous = globalThis.document
  t.after(() => {
    if (previous) globalThis.document = previous
    else delete globalThis.document
  })
  const image = { currentSrc: 'same', naturalWidth: 60, naturalHeight: 20 }
  const surfaces = { canvas: [{ width: 10, height: 4 }, { width: 6, height: 2 }], video: [{ videoWidth: 2, videoHeight: 4 }] }
  globalThis.document = {
    images: [image, image, { src: 'pending', naturalWidth: 0, naturalHeight: 0 }],
    querySelectorAll: selector => surfaces[selector],
  }
  assert.deepEqual(surfaceEstimates(), {
    images: 1, imageRgbaBytes: 4800, canvases: 2, canvasRgbaBytes: 208, videos: 1, videoFrameRgbaBytes: 32,
  })
})

test('page counters stay usable without browser process permission and detach on stop', async () => {
  const calls = []
  const target = {
    async send(method) {
      calls.push(method)
      if (method === 'Runtime.getHeapUsage') return { usedSize: 128, totalSize: 256, backingStorageSize: 12 }
      if (method === 'Memory.getDOMCounters') return { nodes: 42, documents: 2, jsEventListeners: 10 }
      throw Error(method)
    },
    async detach() { calls.push('detach') },
  }
  const browser = {
    browserType: () => ({ name: () => 'chromium' }),
    async newBrowserCDPSession() { throw Error('unavailable') },
  }
  const page = {
    context: () => ({ browser: () => browser, newCDPSession: async () => target }),
    evaluate: async () => ({ canvases: 2 }),
  }
  const memory = await observeMemory(page)
  const sample = await memory.sample('idle')
  assert.equal(sample.name, 'idle')
  assert.equal(sample.total, null)
  assert.deepEqual(sample.js, { usedBytes: 128, totalBytes: 256, embedderBytes: null, backingBytes: 12 })
  assert.equal(sample.dom.nodes, 42)
  assert.equal(sample.estimates.canvases, 2)
  const result = await memory.stop()
  assert.equal(result.end.name, 'end')
  assert.equal(result.peak.polls, 0)
  assert.equal(calls.at(-1), 'detach')
})

test('non-Chromium snapshots tolerate page closure and unsupported APIs', async () => {
  const browser = { browserType: () => ({ name: () => 'webkit' }) }
  const page = {
    context: () => ({ browser: () => browser }),
    async evaluate() { throw Error('closed') },
  }
  const memory = await observeMemory(page)
  const { end } = await memory.stop()
  for (const key of ['total', 'renderer', 'gpu', 'js', 'dom', 'estimates']) assert.equal(end[key], null)
  await assert.rejects(observeMemory(page, { intervalMs: 1 }), { message: 'Memory interval must be at least 100 ms' })
})

test('Linux browser session refreshes the process list at every boundary and resets step peaks', {
  skip: process.platform !== 'linux',
}, async () => {
  const calls = []
  const system = {
    async send(method) {
      calls.push(method)
      if (calls.length === 2) throw Error('browser temporarily unavailable')
      return { processInfo: [] }
    },
    async detach() { calls.push('detach') },
  }
  const browser = {
    browserType: () => ({ name: () => 'chromium' }),
    async newBrowserCDPSession() { return system },
  }
  const page = {
    context: () => ({ browser: () => browser, newCDPSession: async () => null }),
    evaluate: async () => null,
  }
  const memory = await observeMemory(page, { intervalMs: 60000 })
  const desktop = await memory.sample('desktop')
  const idle = await memory.sample('idle')
  const result = await memory.stop()
  assert.equal(desktop.total, null)
  assert.equal(desktop.peak.polls, 2)
  assert.equal(idle.peak.polls, 1)
  assert.equal(idle.total.rssBytes, null)
  assert.equal(result.peak.polls, 4)
  assert.equal(result.peak.total.samples, 0)
  assert.deepEqual(calls, [...Array(4).fill('SystemInfo.getProcessInfo'), 'detach'])
})
