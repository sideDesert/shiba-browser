import { animateCRT, phosphor } from './crt'
import { measureSparks, prepareSparks } from './sparks'
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { observeSize } from '../../lib/observe-size'
import { useHardwareSound } from '../../shared/audio/use-sound'
import { lower, raise, crtOn, crtMs, lidClosedMs } from './shutter-motor'

const phosphorPeakMs = 300

function travel(panel: HTMLElement, open: boolean, progress: number) {
  const stop = open ? raise.duration - 80 : 160 + (lidClosedMs - 160) * progress
  const duration = open ? raise.duration : stop + crtMs
  const accelerate = open ? 235 : 180 * progress
  const brake = open ? 90 : 110 * progress
  const initialSpeed = open ? .4 : 0
  const rampDistance = accelerate * (1 + initialSpeed) / 2
  const speed = 100 / (stop - accelerate + rampDistance - brake / 2)
  const slope = accelerate / (3 * rampDistance)
  const frame = (ms: number, distance: number, easing = 'linear') => ({
    offset: ms / duration,
    transform: `translateX(${(open ? distance : 100 - distance) * progress}%)`,
    easing,
  })
  const slide = panel.animate([
    frame(0, 0, `cubic-bezier(.333333, ${initialSpeed * slope}, .666667, ${1 - slope})`),
    frame(accelerate, speed * rampDistance),
    frame(stop - brake, 100 - speed * brake / 2, 'cubic-bezier(.333333, .666667, .666667, 1)'),
    frame(stop, 100),
    frame(duration, 100),
  ], { duration, fill: 'backwards' })
  return { slide, stop }
}

export function useCarriage(requested: boolean, loaded: boolean, power: boolean, volume: number) {
  const shutter = useRef<HTMLDivElement>(null)
  const phosphorCanvas = useRef<HTMLCanvasElement>(null)
  const paintPhosphor = useRef<ReturnType<typeof phosphor>>(undefined)
  const sparkSurface = useRef<ReturnType<typeof measureSparks>>(undefined)
  const play = useHardwareSound()
  const open = requested && loaded
  const [motion, setMotion] = useState<'open' | 'closed' | 'opening' | 'closing'>(open ? 'open' : 'closed')
  const measure = requested || motion !== 'closed'

  useLayoutEffect(() => {
    const canvas = phosphorCanvas.current
    const panel = shutter.current
    if (!canvas || !panel || !measure || !power) return
    const disconnect = observeSize(() => {
      paintPhosphor.current = phosphor(canvas)
      sparkSurface.current = measureSparks(panel)
    }, panel.parentElement)
    return () => {
      disconnect()
      if (paintPhosphor.current) paintPhosphor.current(0)
      paintPhosphor.current = undefined
      sparkSurface.current = undefined
    }
  }, [measure, power])

  const motor = useRef<ReturnType<typeof play>>(undefined)
  const playMotor = useEffectEvent((clip: typeof raise.sound, offset: number) => play(clip, volume, offset))
  const moving = motion !== (open ? 'open' : 'closed')
  const interrupted = useRef<number | undefined>(undefined)
  const lock = useEffectEvent((lateMs = 0) => {
    play('latch', volume)
    if (!open) motor.current = play(crtOn, volume, lateMs / 1000)
  })

  useLayoutEffect(() => {
    const gain = motor.current && motor.current.gain
    if (gain) gain.gain.setTargetAtTime(volume / 100, gain.context.currentTime, .01)
  }, [volume])

  useLayoutEffect(() => {
    const panel = shutter.current
    const changed = (motion === 'open' || motion === 'opening') !== open
    const destination = open ? 'open' : 'closed'
    if (!panel || !changed || !power || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      interrupted.current = undefined
      setMotion(destination)
      return
    }
    setMotion(open ? 'opening' : 'closing')
    const drive = open ? raise : lower
    const progress = interrupted.current ?? 1
    interrupted.current = undefined
    const canvas = phosphorCanvas.current!
    const sparks = open ? prepareSparks(sparkSurface.current ?? measureSparks(panel)) : undefined
    const { slide, stop } = travel(panel, open, progress)
    const crt = animateCRT(panel, open, stop)
    const beam = (elapsed: number) => {
      if (paintPhosphor.current) paintPhosphor.current(open ? elapsed : stop + crtMs - elapsed)
    }
    let cue: ReturnType<typeof play>
    let driveSource: ReturnType<typeof play>
    let latch: number | undefined
    let quiet = document.hidden
    const silence = () => {
      quiet = true
      clearTimeout(latch)
      if (cue) cue.source.stop()
      if (driveSource) driveSource.source.stop()
      if (motor.current && motor.current !== driveSource) motor.current.source.stop()
      motor.current = undefined
    }
    const visibility = () => {
      if (document.hidden) {
        silence()
        if (sparks) sparks.stop()
      }
    }
    document.addEventListener('visibilitychange', visibility)
    void slide.ready.then(() => {
      if (quiet || slide.startTime === null) return
      const elapsed = Number(slide.currentTime)
      if (open && elapsed < crtMs) {
        cue = playMotor(raise.sound, elapsed / 1000)
        if (cue) cue.source.stop(cue.gain.context.currentTime + (crtMs - elapsed) / 1000)
      }
      if (elapsed < stop) {
        driveSource = playMotor(drive.sound, (elapsed + (open ? crtMs : 0)) / 1000)
        motor.current = driveSource
        if (driveSource && progress < 1) driveSource.source.stop(driveSource.gain.context.currentTime + (stop - elapsed) / 1000)
      }
      if (!open && elapsed < drive.duration) latch = window.setTimeout(() => {
        const lateMs = Math.max(0, Number(slide.currentTime) - stop)
        if (!quiet && lateMs < crtMs) lock(lateMs)
      }, Math.max(0, stop - elapsed))
    }, silence)
    if (sparks) {
      if (document.hidden) sparks.stop()
      else sparks.start(slide)
    }
    let fade: Animation | undefined
    const update = () => {
      const elapsed = Number(slide.currentTime)
      if (open && elapsed >= crtMs) return beam(crtMs)
      if (open && elapsed >= phosphorPeakMs) {
        beam(phosphorPeakMs)
        fade = canvas.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: Math.max(0, crtMs - elapsed), easing: 'ease-out', fill: 'forwards',
        })
        return
      }
      beam(elapsed)
      if (elapsed < stop + crtMs) frame = requestAnimationFrame(update)
    }
    let frame = requestAnimationFrame(update)
    slide.onfinish = () => {
      beam(stop + crtMs)
      setMotion(destination)
      if (open && !quiet) lock()
    }
    return () => {
      if (open && slide.playState === 'running' && panel.offsetWidth) {
        const x = new DOMMatrix(getComputedStyle(panel).transform).m41
        interrupted.current = Math.max(.1, Math.min(1, x / panel.offsetWidth))
      }
      document.removeEventListener('visibilitychange', visibility)
      silence()
      slide.onfinish = null
      slide.cancel()
      crt.forEach(animation => animation.cancel())
      cancelAnimationFrame(frame)
      if (fade) fade.cancel()
      beam(stop + crtMs)
      if (sparks) sparks.stop()
    }
  }, [open, power])
  const rackPowered = motion === 'open' || motion === 'closing'
  return { shutter, phosphorCanvas, open, moving, closing: motion === 'closing', settledOpen: open && motion === 'open', rackPowered }
}
