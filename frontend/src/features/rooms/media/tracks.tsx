import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RemoteAudioTrack, Track } from 'livekit-client'
import { ControlPad } from '../../browser/controlpad'
import type { Send, TouchTap } from '../../browser/use-control-pad'
import { voiceTracks } from './voice-tracks'
import { HardwareVolume } from '../../../shared/audio/use-sound'

function useTrack<T extends HTMLMediaElement>(track: Track) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    track.attach(element)
    return () => { track.detach(element) }
  }, [track])
  return ref
}

export function Video({ track, label, controlled = false, onInput, onTouchTap }: {
  track: Track
  label: string
  controlled?: boolean
  onInput?: Send
  onTouchTap?: TouchTap
}) {
  const [ratio, setRatio] = useState<number | null>(null)
  const ref = useTrack<HTMLVideoElement>(track)
  const measure = () => {
    const element = ref.current
    if (controlled && element) setRatio(element.videoWidth && element.videoHeight ? element.videoWidth / element.videoHeight : null)
  }
  useEffect(measure, [track, controlled])
  const video = <video autoPlay playsInline muted ref={ref} onResize={controlled ? measure : undefined} aria-label={label} />
  return controlled ? <ControlPad aspectRatio={ratio} onInput={onInput} onTouchTap={onTouchTap}>{video}</ControlPad> : video
}

export function Audio({ track, voice }: { track: RemoteAudioTrack; voice: boolean }) {
  const volume = useContext(HardwareVolume)
  const ref = useTrack<HTMLAudioElement>(track)
  useEffect(() => {
    const element = ref.current
    if (!voice || !element) return
    voiceTracks.set(element, track)
    return () => { voiceTracks.delete(element) }
  }, [ref, track, voice])
  useLayoutEffect(() => track.setVolume(volume / 100), [track, volume])
  return <audio autoPlay ref={ref} hidden />
}
