import { useEffect, useSyncExternalStore } from 'react'
import { renderSound, type Sound } from './rain-garden'

export const soundLabels = {
  message: 'Messages', invite: 'Room invites', request: 'Friend requests',
  remote: 'Remote handover', join: 'Room joins', leave: 'Room leaves',
}
type SoundEvent = keyof typeof soundLabels
type Preference = SoundEvent | 'all'
const key = (event: Preference) => 'shiba.sound.' + event

const temporary = new Map<Preference, boolean>()

export function soundEnabled(event: Preference) {
  if (temporary.has(event)) return temporary.get(event)!
  try { return localStorage.getItem(key(event)) !== 'off' } catch { return true }
}

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener)
  window.addEventListener('shiba-sounds', listener)
  return () => {
    window.removeEventListener('storage', listener)
    window.removeEventListener('shiba-sounds', listener)
  }
}

export function useSoundPreference(event: Preference) {
  const enabled = useSyncExternalStore(subscribe, () => soundEnabled(event), () => true)
  function setEnabled(value: boolean) {
    try {
      localStorage.setItem(key(event), value ? 'on' : 'off')
      temporary.delete(event)
    } catch { temporary.set(event, value) }
    window.dispatchEvent(new Event('shiba-sounds'))
  }
  return [enabled, setEnabled] as const
}

let context: AudioContext | undefined
let users = 0
const buffers = new Map<Sound, AudioBuffer>()

function getContext() {
  if (!context || context.state === 'closed') {
    context = new AudioContext()
    buffers.clear()
  }
  return context
}

function activate(event: Event) {
  if (!event.isTrusted || typeof AudioContext !== 'function') return
  try {
    const audio = getContext()
    if (audio.state !== 'running') void audio.resume().catch(() => {})
  } catch {}
}

function playSound(event: SoundEvent) {
  if (!context || context.state !== 'running' || document.hidden || !soundEnabled('all') || !soundEnabled(event)) return
  const sound = event === 'request' ? 'invite' : event
  const buffer = buffers.get(sound) ?? renderSound(context, sound)
  buffers.set(sound, buffer)
  const source = context.createBufferSource()
  source.buffer = buffer
  source.connect(context.destination)
  source.start()
  return source
}

let previews = 0

function mediaPlayback() {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (!session || (previews === 0 && session.type !== 'auto')) return
  try { session.type = 'playback' } catch { return }
  previews++
  return () => {
    if (--previews === 0 && session.type === 'playback') session.type = 'auto'
  }
}

async function previewSound(event: SoundEvent) {
  const restore = mediaPlayback()
  let timer: number | undefined
  try {
    const audio = getContext()
    if (audio.state !== 'running') {
      await Promise.race([
        audio.resume(),
        new Promise((_, reject) => { timer = window.setTimeout(reject, 3000) }),
      ])
    }
    if (audio !== context || audio.state !== 'running') throw new Error('Audio unavailable')
    const source = playSound(event)
    if (source && restore) source.onended = restore
    else if (restore) restore()
  } catch (error) {
    if (restore) restore()
    throw error
  } finally {
    window.clearTimeout(timer)
  }
}

export function useSound(mode: 'preview'): typeof previewSound
export function useSound(): typeof playSound
export function useSound(mode?: 'preview') {
  useEffect(() => {
    if (++users === 1) {
      window.addEventListener('pointerup', activate, true)
      window.addEventListener('keydown', activate, true)
    }
    return () => {
      if (--users) return
      window.removeEventListener('pointerup', activate, true)
      window.removeEventListener('keydown', activate, true)
      if (context) void context.close().catch(() => {})
      context = undefined
      buffers.clear()
    }
  }, [])
  return mode === 'preview' ? previewSound : playSound
}
