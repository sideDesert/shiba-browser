type Report = 'ready' | 'loading' | 'running' | 'failed' | string[]

export function createPerformanceCheck(load = () => import('./performance-sample'),
  voices?: typeof import('../../features/rooms/media/voice-tracks').voiceTracks) {
  let report: Report = 'ready'
  let active: { finish: () => void; cancel: () => void } | undefined
  let generation = 0
  const listeners = new Set<() => void>()

  function update(next: Report) {
    report = next
    for (const notify of listeners) notify()
  }

  return {
    read: () => report,
    subscribe(notify: () => void) {
      listeners.add(notify)
      return () => { listeners.delete(notify) }
    },
    async start() {
      if (report !== 'ready' && report !== 'failed') return
      const run = ++generation
      update('loading')
      try {
        const { samplePerformance } = await load()
        if (run !== generation) return
        if (document.hidden) return update('ready')
        active = samplePerformance(lines => {
          active = undefined
          if (run === generation) update(lines)
        }, undefined, voices)
        update('running')
      } catch {
        if (run === generation) update('failed')
      }
    },
    stop() {
      if (active) active.finish()
    },
    clear() {
      generation++
      if (active) active.cancel()
      active = undefined
      update('ready')
    },
  }
}
