import type { Participant, RemoteAudioTrack, Room, Track } from 'livekit-client'
import { isRoomId } from '../../../lib/identifiers'

export function isViewer(person: { identity: string }) {
  return isRoomId(person.identity)
}

type AudioInput = { id: string; participantId: string; track: RemoteAudioTrack; voice: boolean; speaking: boolean }

function speaking(room: Room, participantId: string) {
  const person = room.remoteParticipants.get(participantId)
  return room.canPlaybackAudio && Boolean(person && person.isSpeaking)
}

export function readMedia(room: Room, source: typeof Track.Source, browserPod?: string) {
  const me = room.localParticipant
  const { videoTrack: local } = me.getTrackPublication(source.ScreenShare) ?? {}
  const camera = (person: Participant) => {
    const publication = person.getTrackPublication(source.Camera)
    return {
      id: person.identity,
      name: person === me ? 'You' : person.name || person.identity,
      video: publication && !publication.isMuted ? publication.videoTrack : undefined,
    }
  }
  const cameras = [camera(me)]
  const audio: AudioInput[] = []
  let browser: string | undefined
  let browserVideo: Track | undefined
  let remoteScreen: Track | undefined
  for (const person of room.remoteParticipants.values()) {
    if (isViewer(person)) cameras.push(camera(person))
    if (!browser && person.identity.startsWith('browser-')) browser = person.identity
    for (const { isMuted, videoTrack, source: kind } of person.videoTrackPublications.values()) {
      if (isMuted || !videoTrack) continue
      if (person.identity === browser) browserVideo ??= videoTrack
      if (kind === source.ScreenShare && isViewer(person)) remoteScreen ??= videoTrack
    }
    let microphone: AudioInput | undefined
    for (const { isMuted, audioTrack, trackSid, source: kind } of person.audioTrackPublications.values()) {
      if (!audioTrack || !('setVolume' in audioTrack)) continue
      const voice = isViewer(person) && kind === source.Microphone
      const input = { id: trackSid, participantId: person.identity, track: audioTrack, voice,
        speaking: voice && speaking(room, person.identity) }
      if (voice) microphone = isMuted ? undefined : input
      else if (!isMuted) audio.push(input)
    }
    if (microphone) audio.push(microphone)
  }
  const ownPod = 'browser-' + me.identity
  const legacy = browser && browser.length === 'browser-'.length + 36
  const controlsBrowser = Boolean(browser && me.identity &&
    (legacy ? browserPod === ownPod : browser.startsWith(ownPod + '-')))
  const attempt = controlsBrowser && browser && browser.slice(ownPod.length + 1)
  const browserInput = controlsBrowser && browserVideo ? room.remoteParticipants.get('input-' + browser) : undefined
  return {
    video: browserVideo ?? remoteScreen ?? local,
    audio, cameras, controlsBrowser,
    browserAttempt: attempt && isRoomId(attempt) ? attempt : undefined,
    browserOnline: Boolean(browser), hasBrowserVideo: Boolean(browserVideo),
    browserInput, browserInputIdentity: browserInput && browserInput.identity,
    camera: me.isCameraEnabled,
    microphone: me.isMicrophoneEnabled,
    sharing: Boolean(local),
    audioBlocked: !room.canPlaybackAudio,
  }
}

export function changedSpeakers(room: Room, current: AudioInput[]) {
  let audio: AudioInput[] | undefined
  for (const [index, input] of current.entries()) {
    if (!input.voice) continue
    const active = speaking(room, input.participantId)
    if (active === input.speaking) continue
    audio ??= current.slice()
    audio[index] = { ...input, speaking: active }
  }
  return audio
}
