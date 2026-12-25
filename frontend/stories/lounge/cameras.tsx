import { useEffect, useRef } from 'react'
import maya from '../../src/features/welcome/participants/maya.mp4'
import theo from '../../src/features/welcome/participants/theo.mp4'
import nina from '../../src/features/welcome/participants/nina.mp4'
import you from '../../src/features/welcome/participants/you.mp4'
const cameras = { Maya: maya, Theo: theo, Nina: nina, You: you }

function CameraPreview({ src, name }: { src: string; name: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const player = video.current!
    const surface = canvas.current!
    const ctx = surface.getContext('2d', { alpha: false })
    if (!ctx || !player.requestVideoFrameCallback) return
    let frame = player.requestVideoFrameCallback(draw)
    function draw() {
      if (surface.width !== player.videoWidth || surface.height !== player.videoHeight) {
        surface.width = player.videoWidth
        surface.height = player.videoHeight
      }
      ctx!.drawImage(player, 0, 0)
      player.hidden = true
      surface.hidden = false
      frame = player.requestVideoFrameCallback(draw)
    }
    return () => player.cancelVideoFrameCallback(frame)
  }, [src])
  const label = name + ' camera preview'
  return (
    <>
      <video ref={video} src={src} autoPlay muted loop playsInline aria-label={label} />
      <canvas ref={canvas} hidden role="img" aria-label={label} />
    </>
  )
}

export const participants = Object.entries(cameras).map(([name, src]) => ({
  id: name, name, media: <CameraPreview src={src} name={name} />,
}))
