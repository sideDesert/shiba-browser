function heap(clock: Performance) {
  const memory = (clock as Performance & { memory?: { usedJSHeapSize: number } }).memory
  return memory && Number.isFinite(memory.usedJSHeapSize) ? Math.round(memory.usedJSHeapSize / 1048576) : null
}

type Calls = typeof import('../../features/rooms/media/call-media').callMedia
type Track = import('livekit-client').Track
type Group = 'VOICE' | 'PROGRAM' | 'CAMERA' | 'SCREEN'
type Counter = 'received' | 'lost' | 'events' | 'samples' | 'silent' | 'delay' | 'emitted' | 'fill' | 'frames' | 'processed' | 'time' | 'drops'
type Counts = Partial<Record<Counter, number>>
type Totals = Counts & { jitter?: number; lastEvent?: number; checks?: number; cpu?: number; network?: number; width?: number }

function add(counts: Counts, key: Counter, value: number | undefined) {
  if (value !== undefined && Number.isFinite(value)) counts[key] = (counts[key] ?? 0) + value
}

function summarize(report: RTCStatsReport, audio: boolean, sending: boolean, playout: boolean) {
  const counts: Counts = {}
  let jitter = -1, width = 0, hasReason = false, cpu = false, network = false
  report.forEach(row => {
    if (playout && row.type === 'media-playout') {
      add(counts, 'fill', row.synthesizedSamplesDuration)
      return
    }
    if (row.type !== (sending ? 'outbound-rtp' : 'inbound-rtp') || row.kind !== (audio ? 'audio' : 'video')) return
    if (audio) {
      add(counts, 'received', row.packetsReceived)
      add(counts, 'lost', row.packetsLost)
      add(counts, 'events', row.concealmentEvents)
      add(counts, 'samples', row.concealedSamples)
      add(counts, 'silent', row.silentConcealedSamples)
      if (Number.isFinite(row.jitterBufferDelay) && Number.isFinite(row.jitterBufferEmittedCount)) {
        add(counts, 'delay', row.jitterBufferDelay)
        add(counts, 'emitted', row.jitterBufferEmittedCount)
      }
      if (Number.isFinite(row.jitter)) jitter = Math.max(jitter, Math.round(row.jitter * 1000))
      return
    }
    add(counts, 'frames', sending ? row.framesSent : row.framesDecoded)
    const processed = sending ? row.framesEncoded : row.framesDecoded
    const time = sending ? row.totalEncodeTime : row.totalDecodeTime
    if (Number.isFinite(time) && Number.isFinite(processed)) {
      add(counts, 'processed', processed)
      add(counts, 'time', time)
    }
    if (!sending) add(counts, 'drops', row.framesDropped)
    if (row.framesPerSecond > 0 && Number.isFinite(row.frameWidth)) width = Math.max(width, row.frameWidth)
    if (sending && row.active !== false && row.framesPerSecond !== 0 && row.qualityLimitationReason) {
      hasReason = true
      cpu ||= row.qualityLimitationReason === 'cpu'
      network ||= row.qualityLimitationReason === 'bandwidth'
    }
  })
  return { counts, jitter, width, hasReason, cpu, network }
}

function mediaQuality(seconds: () => number) {
  const active = new Map<Track, { counts?: Counts }>()
  const pending = new WeakSet<Track>()
  const voice: Totals = {}, program: Totals = {}
  const cameraIn: Totals = {}, cameraOut: Totals = {}, screenIn: Totals = {}, screenOut: Totals = {}
  let partial = false
  let checked = false
  let offset = 0
  let lastPlayout: Counts | undefined

  async function read(track: Track, group: Group, playout: boolean, valid: () => boolean) {
    if (pending.has(track)) return
    const sample: { counts?: Counts } = active.get(track) ?? {}
    active.set(track, sample)
    pending.add(track)
    try {
      const report = await track.getRTCStatsReport()
      if (!report || active.get(track) !== sample || !valid()) return
      const sending = track.isLocal
      const audio = group === 'VOICE' || group === 'PROGRAM'
      const totals = group === 'VOICE' ? voice : group === 'PROGRAM' ? program :
        group === 'CAMERA' ? (sending ? cameraOut : cameraIn) : (sending ? screenOut : screenIn)
      const { counts, jitter, width, hasReason, cpu, network } = summarize(report, audio, sending, playout)
      const before = sample.counts
      sample.counts = counts
      if (playout) {
        if (before && before !== lastPlayout) delete before.fill
        lastPlayout = counts
      }
      if (!before) return
      const primary = audio ? 'received' : 'frames'
      const start = before[primary], end = counts[primary]
      if (start === undefined || end === undefined || end < start) return
      for (const key of Object.keys(counts) as Counter[]) {
        const current = counts[key], last = before[key]
        if (current === undefined || last === undefined || (key !== 'lost' && current < last)) continue
        add(totals, key, current - last)
        if (key === 'events' && current > last) totals.lastEvent = seconds()
      }
      if (jitter >= 0) totals.jitter = Math.max(jitter, totals.jitter ?? 0)
      if (width && end > start) totals.width = Math.max(width, totals.width ?? 0)
      if (hasReason && end > start) {
        totals.checks = (totals.checks ?? 0) + 1
        if (cpu) totals.cpu = (totals.cpu ?? 0) + 1
        if (network) totals.network = (totals.network ?? 0) + 1
      }
    } catch {
      return
    } finally {
      pending.delete(track)
    }
  }

  function poll(calls: Calls, signal: AbortSignal) {
    const present = new Set<Track>()
    const reserved = new Set<Group>()
    const rotating: (() => void)[] = []
    for (const snapshot of calls) {
      const { audio, cameras, video } = snapshot()
      function sample(track: Track | undefined, group: Group) {
        if (!track || present.has(track)) return
        present.add(track)
        const fixed = (group !== 'CAMERA' || track.isLocal) && !reserved.has(group)
        const collect = () => void read(track, group, fixed && group === 'VOICE', () => {
          if (signal.aborted || !calls.has(snapshot)) return false
          const current = snapshot()
          if (group === 'SCREEN') return current.video === track
          if (group === 'CAMERA') return current.cameras.some(tile => tile.video === track)
          return current.audio.some(item => item.track === track && item.voice === (group === 'VOICE'))
        })
        if (fixed) {
          reserved.add(group)
          collect()
        } else rotating.push(collect)
      }
      sample(video, 'SCREEN')
      for (const item of audio) if (!item.voice) sample(item.track, 'PROGRAM')
      const n = Math.max(audio.length, cameras.length)
      for (let i = 0; i < n; i++) {
        if (cameras[i]) sample(cameras[i].video, 'CAMERA')
        if (audio[i] && audio[i].voice) sample(audio[i].track, 'VOICE')
      }
    }
    for (const track of active.keys()) if (!present.has(track)) active.delete(track)
    const slots = 10 - reserved.size
    if (rotating.length > slots) {
      partial = true
      for (let i = 0; i < slots; i++) rotating[(offset + i) % rotating.length]()
      offset = (offset + slots) % rotating.length
    } else {
      offset = 0
      for (const collect of rotating) collect()
    }
    if (present.size) checked = true
  }

  function append(lines: string[]) {
    function sound(label: string, t: Totals) {
      if (t.received === undefined) return
      if (t.lost !== undefined) {
        const missing = Math.max(0, t.lost)
        lines.push(label + ' LOST ' + missing + ' OF ' + (t.received + missing))
      }
      if (t.jitter !== undefined) lines.push(label + ' JITTER MAX ' + t.jitter + ' MS')
      if (t.events !== undefined) lines.push(label + ' CONCEALMENTS ' + t.events)
      if (t.samples !== undefined) lines.push(label + ' CONCEALED SAMPLES ' + t.samples)
      if (t.silent !== undefined) lines.push(label + ' SILENT CONCEALED SAMPLES ' + t.silent)
      if (t.delay !== undefined && t.emitted) lines.push(label + ' BUFFER AVG ' + Math.round(t.delay * 1000 / t.emitted) + ' MS')
      if (t.lastEvent !== undefined) lines.push(label + ' LAST EVENT BY ' + t.lastEvent + ' S')
    }
    function picture(label: string, t: Totals, sending: boolean) {
      if (t.frames === undefined) return
      lines.push(label + (sending ? ' SENT ' : ' DECODED ') + t.frames)
      if (t.drops !== undefined) lines.push(label + ' DROPS ' + t.drops)
      const stage = label + (sending ? ' ENCODE' : ' DECODE')
      if (t.width) lines.push(stage + ' MAX ' + t.width + ' PX')
      if (t.time !== undefined && t.processed) lines.push(stage + ' AVG ' + Math.round(t.time * 10000 / t.processed) / 10 + ' MS')
      if (t.checks) {
        lines.push(label + ' CPU LIMIT ' + (t.cpu ?? 0) + ' OF ' + t.checks)
        lines.push(label + ' NET LIMIT ' + (t.network ?? 0) + ' OF ' + t.checks)
      }
    }
    const initial = lines.length
    sound('VOICE', voice)
    sound('PROGRAM', program)
    if (voice.fill !== undefined) lines.push('PLAYOUT FILL ' + Math.round(voice.fill * 1000) + ' MS')
    picture('CAMERA', cameraOut, true)
    picture('CAMERA', cameraIn, false)
    picture('SCREEN', screenOut, true)
    picture('SCREEN', screenIn, false)
    if (checked && lines.length === initial) lines.push('NO CALL STATS SAMPLE')
    if (partial) lines.push('CALL TRACK SAMPLE LIMITED')
  }

  return { poll, append, clear: () => active.clear() }
}

export function samplePerformance(done: (lines: string[]) => void, host = window, calls?: Calls) {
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
  const quality = mediaQuality(() => Math.ceil((performance.now() - start) / 1000))
  const videos = new WeakMap<HTMLVideoElement, VideoPlaybackQuality>()

  function tick() {
    const now = performance.now()
    gaps.push(now - last)
    last = now
    frame = host.requestAnimationFrame(tick)
  }

  function media() {
    if (calls && !cleanup.signal.aborted) quality.poll(calls, cleanup.signal)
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
    quality.clear()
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
