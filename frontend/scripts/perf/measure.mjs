export function instrument() {
  const supported = PerformanceObserver.supportedEntryTypes
  const frames = []
  const tasks = []
  const longFrames = []
  const events = []
  const inputs = []
  const signals = []
  let lastPaint = null
  performance.setResourceTimingBufferSize(3000)
  const observers = []
  function watch(type, store, options = {}) {
    if (!supported.includes(type)) return
    const push = entries => entries.forEach(store)
    const observer = new PerformanceObserver(list => push(list.getEntries()))
    observer.observe({ type, buffered: true, ...options })
    observers.push(() => push(observer.takeRecords()))
  }
  watch('largest-contentful-paint', entry => { lastPaint = entry.startTime })
  watch('longtask', entry => tasks.push([entry.startTime, entry.duration]))
  watch('long-animation-frame', entry => longFrames.push([entry.startTime, entry.duration, entry.blockingDuration]))
  watch('event', entry => {
    if (entry.interactionId) events.push([entry.startTime, entry.duration, entry.name, entry.interactionId,
      entry.processingStart - entry.startTime, entry.processingEnd - entry.processingStart])
  }, { durationThreshold: 16 })
  for (const name of ['click', 'keydown', 'pointerdown', 'input']) {
    window.addEventListener(name, e => inputs.push([e.timeStamp, name, performance.now()]), true)
  }
  const note = name => {
    signals.push([performance.now(), name])
    performance.mark('shiba:' + name)
  }
  const animate = Element.prototype.animate
  Element.prototype.animate = function (...args) {
    const animation = animate.apply(this, args)
    if (this.classList.contains('sv-shutter')) {
      note('shutter-requested')
      void animation.ready.then(() => {
        note('shutter-ready')
        if (typeof animation.startTime === 'number') signals.push([animation.startTime, 'shutter-start', performance.now()])
      }, () => {})
    }
    return animation
  }
  const first = new MutationObserver(() => {
    const shell = document.querySelector('.hibari-console')
    if (!shell || !shell.querySelector('.desktop-dock button')) return
    first.disconnect()
    note('dock')
    const bay = shell.querySelector('.sv-back')
    if (bay) {
      const mounted = new MutationObserver(() => {
        if (!bay.querySelector('.rig')) return
        note('panel-mounted')
        mounted.disconnect()
      })
      mounted.observe(bay, { childList: true })
    }
    new MutationObserver(() => {
      const direction = shell.dataset.open === 'true' ? 'open' : 'close'
      note((shell.hasAttribute('data-moving') ? 'moving-' : 'settled-') + direction)
    }).observe(shell, { attributes: true, attributeFilter: ['data-moving'] })
  })
  first.observe(document, { childList: true, subtree: true })
  const tick = t => {
    frames.push([performance.now(), t])
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)

  let start = 0
  let step = 'desktop'
  window.shibaBench = {
    note,
    begin(name) {
      start = performance.now()
      step = name
      performance.mark('shiba:start:' + name)
    },
    lateEntries() {
      for (const flush of observers) flush()
      return { events, tasks, longFrames }
    },
    end() {
      const end = performance.now()
      performance.mark('shiba:end:' + step)
      for (const flush of observers) flush()
      const since = rows => rows.filter(row => row[0] >= start)
      const resources = performance.getEntriesByType('resource').filter(r => r.responseEnd >= start).map(r => {
        const url = new URL(r.name)
        return [r.startTime, r.responseEnd, url.protocol === 'blob:' ? 'blob' : url.pathname.slice(0, 140),
          r.encodedBodySize, r.transferSize, r.initiatorType, r.decodedBodySize]
      })
      const paints = performance.getEntriesByName('first-contentful-paint')
      const [navigation] = performance.getEntriesByType('navigation')
      return {
        name: step, start, end, frames: since(frames), inputs: since(inputs),
        signals: signals.filter(([at, , observed]) => (observed ?? at) >= start),
        events: since(events), tasks: since(tasks), longFrames: since(longFrames), resources,
        supported, ...(start === 0 && { fcp: paints.length ? paints[0].startTime : null, lcpAtDock: lastPaint,
          ttfb: navigation ? navigation.responseStart : null }),
      }
    },
  }
}

const round = ms => Math.round(ms * 10) / 10
const max = values => values.length ? round(Math.max(...values)) : null
const total = values => round(values.reduce((n, value) => n + value, 0))

export function percentile(values, fraction) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return null
  return round(sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)])
}

export function cadence(frames, from, to) {
  const times = [from, ...frames.map(row => row[0]).filter(t => t > from && t < to), to]
  const gaps = times.slice(1).map((t, i) => t - times[i])
  return {
    callbacks: times.length - 2,
    gapP95: percentile(gaps, .95),
    worstGap: max(gaps),
    gapsOver50: gaps.filter(gap => gap > 50).length,
    gapsOver100: gaps.filter(gap => gap > 100).length,
  }
}

function shutterMetrics(signals, inputs, frames, end) {
  const click = inputs.find(input => input[1] === 'click')
  const moves = signals.filter(([, name]) => name === 'moving-open' || name === 'moving-close')
  const stops = signals.filter(([, name]) => name === 'settled-open' || name === 'settled-close')
  if (!click || moves.length !== 1 || stops.length !== 1) return {}
  const [move, direction] = moves[0]
  const [settled, destination] = stops[0]
  if (destination !== direction.replace('moving', 'settled') ||
      !(click[2] <= move && move <= settled && settled <= end)) return {}

  const first = inputs[0][0]
  const timestamp = name => {
    const signal = signals.find(row => row[1] === name)
    return signal && signal[0]
  }
  const mount = timestamp('panel-mounted')
  const request = timestamp('shutter-requested')
  const ready = timestamp('shutter-ready')
  const scheduled = timestamp('shutter-start')
  const single = signals.filter(row => row[1] === 'shutter-requested').length <= 1
  const requested = single && request >= click[2] && request <= settled
  const resolved = requested && ready >= request && ready <= settled
  const afterRequest = request === undefined ? scheduled >= move : requested && scheduled >= request
  const valid = afterRequest && scheduled <= settled && (ready === undefined || resolved && scheduled <= ready)
  const travelTime = direction === 'moving-open' ? 820 : 660
  return {
    ...(mount >= click[2] && mount <= settled && { clickToMount: round(mount - click[0]) }),
    clickToMotion: round(move - click[0]),
    clickToReady: round(settled - click[0]),
    inputToReady: round(settled - first),
    motion: cadence(frames, move, settled),
    ...(requested && { inputToRequest: round(request - first) }),
    ...(resolved && { inputToAnimationReady: round(ready - first) }),
    slideTimingInvalid: scheduled !== undefined && !valid,
    ...(valid && {
      clickToSlide: round(scheduled - click[0]),
      inputToSlide: round(scheduled - first),
      ...(requested && { requestToSlide: round(scheduled - request) }),
      travel: cadence(frames, scheduled, Math.min(scheduled + travelTime, settled)),
    }),
  }
}

function feedbackEstimate(events, input) {
  if (!input) return null
  const match = events.find(([at, , name]) => name === input[1] && at === input[0])
  return match ? round(match[1]) : null
}

export function summarize(sample) {
  const { frames, start, end, actionEnd, tasks, inputs, longFrames, resources, signals, supported } = sample
  const dock = signals.find(row => row[1] === 'dock')
  const first = inputs.length ? inputs[0][0] : start
  const lastKey = inputs.findLast(input => input[1] === 'keydown')
  const toResult = input => input && input[2] <= actionEnd && actionEnd <= end ? round(actionEnd - input[0]) : null
  const events = sample.events.filter(([at]) => at >= start && at < end)
  const interactions = new Map()
  for (const [, duration, , id] of events) interactions.set(id, Math.max(interactions.get(id) ?? 0, duration))
  const durations = [...interactions.values()]
  return {
    name: sample.name,
    duration: round(end - start),
    firstInputAt: inputs.length ? round(first) : null,
    fromInput: inputs.length ? round(end - first) : null,
    inputToResult: toResult(inputs[0]),
    lastKeyToResult: toResult(lastKey),
    firstFeedbackEstimate: feedbackEstimate(events, inputs[0]),
    lastKeyFeedbackEstimate: feedbackEstimate(events, lastKey),
    inputToLastPresentation: inputs.length ? max(events.filter(([at]) => at >= first).map(([at, ms]) => at + ms - first)) : null,
    inputToHandler: inputs.length ? round(inputs[0][2] - first) : null,
    firstFrameCallback: inputs.length ? firstCallback(frames, inputs[0][2], first) : null,
    interactionCount: interactions.size, worstInteraction: max(durations), interactionP95: percentile(durations, .95),
    longestInputDelay: max(events.map(row => row[4])),
    longestProcessing: max(events.map(row => row[5])),
    longestPresentation: max(events.map(row => Math.max(0, row[1] - row[4] - row[5]))),
    ...cadence(frames, start === 0 && frames.length ? frames[0][0] : first, end),
    longTasks: supported.includes('longtask') ? tasks.length : null, worstTask: max(tasks.map(row => row[1])),
    blocking: supported.includes('longtask') ? total(tasks.map(row => Math.max(0, row[1] - 50))) : null,
    inputBlocking: inputs.length && supported.includes('longtask')
      ? total(tasks.map(([at, ms]) => Math.max(0, Math.min(end, at + ms) - Math.max(first, at + 50)))) : null,
    longFrames: supported.includes('long-animation-frame') ? longFrames.length : null, worstFrame: max(longFrames.map(row => row[1])),
    requests: resources.length,
    encodedBytes: total(resources.map(r => r[3] ?? 0)),
    transferBytes: total(resources.map(r => r[4] ?? 0)),
    ...(dock && { dock: round(dock[0]), fcp: sample.fcp, lcpAtDock: sample.lcpAtDock, ttfb: sample.ttfb }),
    ...shutterMetrics(signals, inputs, frames, end),
  }
}

function firstCallback(frames, dispatched, first) {
  const callback = frames.find(([time]) => time >= dispatched)
  return callback ? round(callback[0] - first) : null
}
