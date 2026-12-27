import type { RemoteAudioTrack } from 'livekit-client'

export const voiceTracks = new WeakMap<HTMLAudioElement, RemoteAudioTrack>()
