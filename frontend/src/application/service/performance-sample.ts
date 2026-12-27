function heap(clock: Performance) {
  const memory = (clock as Performance & { memory?: { usedJSHeapSize: number } }).memory
  return memory && Number.isFinite(memory.usedJSHeapSize) ? Math.round(memory.usedJSHeapSize / 1048576) : null
}

type Voices = typeof import('../../features/rooms/media/voice-tracks').voiceTracks

function voiceQuality() {
  const previous = new WeakMap<object, { received: number; lost: number; concealed?: number }>()
  const pending = new WeakSet<object>()
  let received = 0
  let lost = 0
  let concealed = -1
  let jitter = -1
  let sampled = false

  async function poll(element: HTMLAudioElement, voices: Voices, signal: AbortSignal) {
    const track = voices.get(element)
    if (!track || pending.has(track)) return
    pending.add(track)
    try {
      const report = await track.getRTCStatsReport()
      if (signal.aborted || voices.get(element) !== track) return
      if (!report) return
      report.forEach(row => {
        if (row.type !== 'inbound-rtp' || row.kind !== 'audio') return
        const { packetsReceived, packetsLost, concealmentEvents } = row
        if (!Number.isFinite(packetsReceived) || !Number.isFinite(packetsLost)) return
        const before = previous.get(track)
        previous.set(track, { received: packetsReceived, lost: packetsLost, concealed: concealmentEvents })
        if (!before || packetsReceived < before.received) return
        sampled = true
        received += packetsReceived - before.received
        lost += packetsLost - before.lost
        if (Number.isFinite(row.jitter)) jitter = Math.max(jitter, Math.round(row.jitter * 1000))
        if (before.concealed !== undefined && Number.isFinite(concealmentEvents)) {
          concealed = Math.max(0, concealed) + Math.max(0, concealmentEvents - before.concealed)
        }
      })
    } catch {
      return
    } finally {
      pending.delete(track)
    }
  }

  function append(lines: string[]) {
    if (!sampled) return
    const missing = Math.max(0, lost)
    lines.push('VOICE LOST ' + missing + ' OF ' + (received + missing))
    if (jitter >= 0) lines.push('VOICE JITTER MAX ' + jitter + ' MS')
    if (concealed >= 0) lines.push('VOICE CONCEALMENTS ' + concealed)
  }

  return { poll, append }
}

export function samplePerformance(done: (lines: string[]) => void, host = window, voices?: Voices) {
  const { document, performance, PerformanceObserver } = host
  const start = performance.now()
  const initialHeap = heap(performance)
  const scale = host.devicePixelRatio
  const area = host.innerWidth * host.innerHeight * scale ** 2
  const cleanup = new AbortController()
  const close: (() => void)[] = []
  const gaps: number[] = []
  let last = start
  let frame = 0
  let input = 0
  let queue = -1
  let tasks = 0
  let longest = 0
  let requests = 0
  let bytes = 0
  let errors = 0
  let statuses = 0
  let total = 0
  let dropped = 0
  const quality = voiceQuality()
  const videos = new WeakMap<HTMLVideoElement, VideoPlaybackQuality>()

  function tick() {
    const now = performance.now()
    gaps.push(now - last)
    last = now
    frame = host.requestAnimationFrame(tick)
  }

  function media() {
    if (voices && !cleanup.signal.aborted) {
      for (const element of document.getElementsByTagName('audio')) void quality.poll(element, voices, cleanup.signal)
    }
    for (const video of document.getElementsByTagName('video')) {
      if (!video.getVideoPlaybackQuality) continue
      const current = video.getVideoPlaybackQuality()
      const previous = videos.get(video)
      if (previous && current.totalVideoFrames >= previous.totalVideoFrames && current.droppedVideoFrames >= previous.droppedVideoFrames) {
        total += current.totalVideoFrames - previous.totalVideoFrames
        dropped += current.droppedVideoFrames - previous.droppedVideoFrames
      }
      videos.set(video, current)
    }
  }

  function observe(type: string, record: (entry: PerformanceEntry) => void) {
    if (!PerformanceObserver || !PerformanceObserver.supportedEntryTypes || !PerformanceObserver.supportedEntryTypes.includes(type)) return false
    function collect(entries: PerformanceEntry[]) {
      for (const entry of entries) if (entry.startTime >= start) record(entry)
    }
    const observer = new PerformanceObserver(list => collect(list.getEntries()))
    try {
      const init = type === 'event' ? { type, durationThreshold: 16 } : { type }
      observer.observe(init)
    } catch {
      return
      observer.disconnect()
      return false
    }
    close.push(() => {
      collect(observer.takeRecords())
      observer.disconnect()
    })
    return true
  }

  const events = observe('event', entry => {
    if (!['click', 'keydown', 'pointerdown', 'pointerup', 'input'].includes(entry.name)) return
    input = Math.max(input, entry.duration)
    const delay = (entry as PerformanceEventTiming).processingStart - entry.startTime
    if (Number.isFinite(delay)) queue = Math.max(queue, delay)
  })
  const longTasks = observe('longtask', entry => {
    tasks++
    longest = Math.max(longest, entry.duration)
  })
  const resources = observe('resource', entry => {
    const { transferSize, responseStatus } = entry as PerformanceResourceTiming
    requests++
    bytes += transferSize || 0
    if (responseStatus) statuses++
    if (responseStatus >= 400) errors++
  })

  function inputDelay(event: Event) {
    const delay = performance.now() - event.timeStamp
    if (event.isTrusted && event.timeStamp >= start && delay >= 0) queue = Math.max(queue, delay)
  }

  const options = { signal: cleanup.signal, passive: true, capture: true }
  for (const type of ['pointerdown', 'keydown', 'input']) host.addEventListener(type, inputDelay, options)
  const timeout = host.setTimeout(finish, 30000)
  const interval = host.setInterval(media, 1000)
  frame = host.requestAnimationFrame(tick)
  media()
  host.addEventListener('pagehide', finish, options)
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish() }, options)

  function cancel() {
    cleanup.abort()
    host.clearTimeout(timeout)
    host.clearInterval(interval)
    host.cancelAnimationFrame(frame)
    for (const disconnect of close) disconnect()
  }

  function finish() {
    if (cleanup.signal.aborted) return
    const end = performance.now()
    const finalHeap = heap(performance)
    cancel()
    media()
    gaps.sort((a, b) => a - b)
    const ms = (value: number) => Math.round(value) + ' MS'
    const lines = [
      'SAMPLE ' + ms(end - start),
      'DISPLAY ' + Math.round(area / 100000) / 10 + ' MP AT ' + Math.round(scale * 4) / 4 + 'X',
    ]
    if (gaps.length) {
      lines.push('FRAME GAP P95 ' + ms(gaps[Math.ceil(gaps.length * .95) - 1]))
      lines.push('MAX FRAME GAP ' + ms(gaps[gaps.length - 1]))
    }
    lines.push('MAX INPUT ' + (!events ? 'UNAVAILABLE' : input ? ms(input) : 'NO SAMPLE'))
    if (queue >= 0) lines.push('MAX INPUT DELAY ' + ms(queue))
    if (longTasks) lines.push('LONG TASKS ' + tasks + ' / MAX ' + ms(longest))
    if (initialHeap !== null && finalHeap !== null) lines.push('JS HEAP ' + initialHeap + ' TO ' + finalHeap + ' MIB')
    if (resources) lines.push('REQUESTS ' + requests + ' / ' + Math.round(bytes / 1024) + ' KIB')
    if (statuses) lines.push('HTTP ERRORS ' + errors + ' OF ' + statuses)
    if (total) lines.push('VIDEO DROPS ' + dropped + ' OF ' + total)
    quality.append(lines)
    done(lines)
  }

  return { finish, cancel }
}
