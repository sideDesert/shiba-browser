import opening from './shutter.pcm'
import whine from './crt-on.pcm'
import closing from './return.pcm'

export const crtMs = 450
export const liftMs = 900
export const lidClosedMs = 660
export const raise = { duration: liftMs, sound: { stereoPcm16Planes: opening, sampleRate: 24000 } }
export const crtOn = { stereoPcm16Planes: whine, sampleRate: 24000 }
export const lower = { duration: lidClosedMs + crtMs, sound: { stereoPcm16Planes: closing, sampleRate: 24000 } }
