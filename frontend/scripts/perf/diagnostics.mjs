import { open, writeFile } from 'node:fs/promises'
import { once } from 'node:events'

export async function observe(page, { cpu, latency, bandwidth, trace, film }, path) {
  const chromium = page.context().browser().browserType().name() === 'chromium'
  if (!chromium) {
    if (cpu !== 1 || latency || bandwidth || trace || film) throw Error('CPU, network shaping and Chrome tracing require Chromium')
    return { sample: async () => ({}), stop: async () => {} }
  }
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  if (cpu !== 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  if (latency || bandwidth) {
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency, downloadThroughput: bandwidth || -1, uploadThroughput: bandwidth ? bandwidth / 4 : -1,
    })
  }
  let recording, onFrame, writeError
  let writes = Promise.resolve()
  if (film) {
    recording = await open(path.replace('.trace.json.gz', '.frames.jsonl'), 'w')
    onFrame = ({ data, metadata, sessionId }) => {
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
      const line = JSON.stringify({ timestamp: metadata.timestamp, data }) + '\n'
      writes = writes.then(() => recording.writeFile(line)).catch(error => { writeError = error })
    }
    cdp.on('Page.screencastFrame', onFrame)
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 480, maxHeight: 480 })
  }
  const nodes = new Map()
  if (trace) {
    cdp.on('LayerTree.layerTreeDidChange', ({ layers }) => {
      for (const layer of layers ?? []) {
        const { layerId, backendNodeId, width, height, drawsContent } = layer
        if (drawsContent && backendNodeId) nodes.set(layerId, { backendNodeId, width, height })
      }
    })
    await cdp.send('LayerTree.enable')
    await cdp.send('Tracing.start', {
      transferMode: 'ReturnAsStream', streamCompression: 'gzip',
      categories: ['-*', 'devtools.timeline', 'blink.user_timing', 'v8', 'loading', 'toplevel', 'gpu',
        'cc', 'disabled-by-default-devtools.timeline.frame', 'disabled-by-default-v8.cpu_profiler'].join(','),
    })
  }
  const timers = ['TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration']
  const counts = ['LayoutCount', 'RecalcStyleCount']
  let last = {}
  async function sample() {
    const { metrics } = await cdp.send('Performance.getMetrics')
    const stats = Object.fromEntries(metrics.map(m => [m.name, m.value]))
    const values = { heapBytes: stats.JSHeapUsedSize, nodes: stats.Nodes, listeners: stats.JSEventListeners }
    for (const name of [...timers, ...counts]) {
      values[name] = Math.round((stats[name] - (last[name] ?? 0)) * (timers.includes(name) ? 1000 : 1))
    }
    last = stats
    return values
  }
  async function stop() {
    if (recording) {
      await cdp.send('Page.stopScreencast')
      cdp.off('Page.screencastFrame', onFrame)
      await writes
      await recording.close()
      if (writeError) throw writeError
    }
    if (!trace) return
    const done = once(cdp, 'Tracing.tracingComplete')
    await cdp.send('Tracing.end')
    const [{ stream }] = await done
    await writeFile(path.replace('.trace.json.gz', '.layers.txt'), JSON.stringify(Object.fromEntries(nodes)))
    const file = await open(path, 'w')
    try {
      for (;;) {
        const result = await cdp.send('IO.read', { handle: stream, size: 1024 * 1024 })
        await file.writeFile(Buffer.from(result.data, result.base64Encoded ? 'base64' : 'utf8'))
        if (result.eof) break
      }
    } finally {
      await file.close()
      await cdp.send('IO.close', { handle: stream })
    }
  }
  return { sample, stop }
}
