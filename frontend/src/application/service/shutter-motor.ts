import opening from './shutter.pcm?url'
import whine from './crt-on.pcm?url'
import closing from './return.pcm?url'
import { loadRecording } from '../../shared/audio/recording'
import { soundEnabled } from '../../shared/audio/use-sound'

export const crtMs = 450
export const liftMs = 900
export const lidClosedMs = 660
export const raise = { duration: liftMs, sound: { url: opening, sampleRate: 24000 } }
export const crtOn = { url: whine, sampleRate: 24000 }
export const lower = { duration: lidClosedMs + crtMs, sound: { url: closing, sampleRate: 24000 } }

export function warmMotor() {
  if (!soundEnabled('all')) return
  void loadRecording(raise.sound)
}

export function warmReturn() {
  if (!soundEnabled('all')) return
  void loadRecording(lower.sound)
  void loadRecording(crtOn)
}
