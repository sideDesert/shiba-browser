import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RemoteAudioTrack, Track } from 'livekit-client'
import { ControlPad } from '../../browser/controlpad'
import type { Send, TouchTap } from '../../browser/use-control-pad'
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

export function Audio({ track, gain = 1 }: { track: RemoteAudioTrack; gain?: number }) {
  const volume = useContext(HardwareVolume)
  const ref = useTrack<HTMLAudioElement>(track)
  useLayoutEffect(() => track.setVolume(volume / 100 * gain), [track, volume, gain])
  return <audio autoPlay ref={ref} hidden />
}
