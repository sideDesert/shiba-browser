import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'
import { isMotor, renderSound, type HardwareSound, type Sound } from './rain-garden'
import { playRecording, type Recording } from './recording'

type SoundEvent = 'message' | 'invite' | 'request' | 'remote' | 'join' | 'leave'
type Preference = SoundEvent | 'all' | 'startup' | 'dial' | 'ducking'
const key = (event: Preference) => 'shiba.sound.' + event

const temporary = new Map<Preference, boolean>()

export function soundEnabled(event: Preference) {
  if (temporary.has(event)) return temporary.get(event)!
  try {
    const value = localStorage.getItem(key(event))
    return event === 'ducking' ? value === 'on' : value !== 'off'
  } catch { return event !== 'ducking' }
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
  const enabled = useSyncExternalStore(subscribe, () => soundEnabled(event), () => event !== 'ducking')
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

let resuming: AudioContext | undefined

function resumeHardware(audio: AudioContext) {
  if (audio.state === 'running') return
  resuming = audio
  const clear = () => { if (resuming === audio) resuming = undefined }
  void audio.resume().then(clear, clear)
}

let warmup: number | undefined

function prepareAudio() {
  warmup = undefined
  if (context || document.hidden || !soundEnabled('all') || typeof AudioContext !== 'function') return
  try {
    const audio = getContext()
    void audio.suspend().catch(() => {})
  } catch {}
}

function activate(event: Event) {
  if (!event.isTrusted || typeof AudioContext !== 'function') return
  try {
    const audio = getContext()
    resumeHardware(audio)
  } catch {}
}

function playSound(event: SoundEvent) {
  if (!context || context.state !== 'running' || document.hidden || !soundEnabled('all') || !soundEnabled(event)) return
  return playBuffer(context, event === 'request' ? 'invite' : event)
}

type AlertSound = 'message' | 'invite' | 'request'

export async function pingOnce(ids: string[], sound: AlertSound, deadline = Infinity) {
  const key = 'shiba.alerts.played'
  try {
    return await navigator.locks.request(key, () => {
      const played: string[] = JSON.parse(localStorage.getItem(key) ?? '[]')
      const fresh = ids.filter(id => !played.includes(id))
      if (!fresh.length || !soundEnabled('all') || !soundEnabled(sound)) return true
      if (!context || context.state !== 'running' || Date.now() > deadline) return false
      localStorage.setItem(key, JSON.stringify([...played, ...fresh].slice(-256)))
      playBuffer(context, sound === 'request' ? 'invite' : sound)
      return true
    })
  } catch {
    return false
  }
}

function playBuffer(context: AudioContext, sound: Sound, output: AudioNode = context.destination, offset = 0) {
  const buffer = buffers.get(sound) ?? renderSound(context, sound)
  buffers.set(sound, buffer)
  const source = context.createBufferSource()
  source.buffer = buffer
  source.connect(output)
  source.start(0, offset)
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
      if (typeof requestIdleCallback === 'function')
        warmup = requestIdleCallback(prepareAudio)
      window.addEventListener('pointerup', activate, true)
      window.addEventListener('keydown', activate, true)
    }
    return () => {
      if (--users) return
      if (warmup !== undefined) cancelIdleCallback(warmup)
      warmup = undefined
      window.removeEventListener('pointerup', activate, true)
      window.removeEventListener('keydown', activate, true)
      if (context) void context.close().catch(() => {})
      context = undefined
      buffers.clear()
    }
  }, [])
  return mode === 'preview' ? previewSound : playSound
}

export const HardwareVolume = createContext(65)

export function useHardwareSound() {
  useSound()
  const level = useContext(HardwareVolume)
  return (sound: HardwareSound | Recording, volume = level, offset = 0) => {
    if (typeof sound === 'string' && isMotor(sound) && (!context || context.state !== 'running')) return
    if (!volume || !soundEnabled('all') || document.hidden || typeof AudioContext !== 'function') return
    try {
      const audio = getContext()
      if (resuming !== audio) resumeHardware(audio)
      const gain = audio.createGain()
      gain.gain.value = volume / 100
      gain.connect(audio.destination)
      const source = typeof sound === 'object' && 'url' in sound
        ? playRecording(audio, sound, gain, offset, () => !document.hidden && soundEnabled('all'))
        : playBuffer(audio, sound, gain, offset)
      return { source, gain }
    } catch {}
  }
}
