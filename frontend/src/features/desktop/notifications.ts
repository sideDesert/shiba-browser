import { useEffect, useRef } from 'react'

export function useNotificationCount(count: number | undefined, path: string) {
  useEffect(() => {
    if (!count) return
    const title = document.title
    const withCount = '(' + count + ') ' + title
    document.title = withCount
    return () => {
      if (document.title === withCount) document.title = title
    }
  }, [count, path])

  useEffect(() => {
    if (count !== undefined && typeof navigator.setAppBadge === 'function') {
      void navigator.setAppBadge(count).catch(() => {})
    }
  }, [count])

  useEffect(() => () => {
    if (typeof navigator.setAppBadge === 'function') void navigator.setAppBadge(0).catch(() => {})
  }, [])
}

export function useNotificationChime() {
  const audio = useRef<AudioContext | undefined>(undefined)

  useEffect(() => {
    if (typeof AudioContext !== 'function') return
    function activate(event: Event) {
      if (!event.isTrusted) return
      try {
        audio.current ??= new AudioContext()
        if (audio.current.state !== 'running') void audio.current.resume().catch(() => {})
      } catch {}
    }
    window.addEventListener('pointerup', activate, true)
    window.addEventListener('keydown', activate, true)
    return () => {
      window.removeEventListener('pointerup', activate, true)
      window.removeEventListener('keydown', activate, true)
      if (audio.current) {
        void audio.current.close().catch(() => {})
        audio.current = undefined
      }
    }
  }, [])

  return () => {
    const context = audio.current
    if (!context || context.state !== 'running' || document.hidden) return
    const now = context.currentTime
    for (const [frequency, delay] of [[660, 0], [880, .055]]) {
      const start = now + delay
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(.035, start + .012)
      gain.gain.exponentialRampToValueAtTime(.001, start + .12)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start(start)
      oscillator.stop(start + .13)
    }
  }
}
