import { crystalFrame } from './service-classes'
import { observeSize } from '../../lib/observe-size'
import { type PointerEvent, useEffect, useLayoutEffect, useRef } from 'react'
import { Button } from '../../components/ui/button'
import { CrystalInterior, eye, type Point } from './crystal-interior'
import { crystalMaterial } from './crystal-material'
import motion from './crystal-creature.webm'
import shell from './smoky-quartz.png'
import still from './living-quartz.webp'

function aim(event: PointerEvent<HTMLElement>): Point {
  const rect = event.currentTarget.getBoundingClientRect()
  const x = Math.max(0, Math.min(100, (100 * (event.clientX - rect.left)) / rect.width))
  const y = (100 * (event.clientY - rect.top)) / rect.height
  const crown = Math.max(40 - 1.1 * x, ((64 - x) * 29) / 54, ((x - 64) * 33) / 36)
  return { x, y: Math.max(crown, Math.min(100, y)) }
}

export function CrystalCreature({ active, powered, paused }: { active: boolean; powered: boolean; paused: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pointer = useRef<number | null>(null)
  const world = useRef<CrystalInterior | null>(null)
  const shot = useRef({ point: eye, fired: -Infinity })
  const redraw = useRef(() => {})
  const suspended = useRef(paused)
  const syncPlayback = useRef(() => {})

  useLayoutEffect(() => {
    suspended.current = paused
    syncPlayback.current()
  }, [paused])

  useEffect(() => {
    if (!active && world.current) world.current.save()
  }, [active])

  function fire(point: Point, first = true) {
    const now = performance.now()
    shot.current = { point, fired: now }
    if (world.current) world.current.strike(point, first ? 1 : 0.12)
    redraw.current()
  }

  function release() {
    pointer.current = null
    redraw.current()
  }

  useEffect(() => {
    const surface = canvas.current!
    const clip = video.current!
    if (!powered) return
    const interior = (world.current ??= new CrystalInterior())
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const handheld = matchMedia('(pointer: coarse) and (max-width: 660px), (pointer: coarse) and (max-height: 500px) and (max-width: 960px)')
    let gpu: ReturnType<typeof crystalMaterial> = null
    let playing = false
    let frame = 0
    let previous = 0
    let lastStrike = -Infinity
    let lastSave = 0
    let drawnStrike = -Infinity

    function playback(enabled: boolean) {
      if (playing === enabled) return
      playing = enabled
      if (enabled) void clip.play().catch(() => {})
      else clip.pause()
    }
    function draw(now: number) {
      frame = 0
      if (document.hidden || suspended.current) return
      const held = pointer.current !== null
      const { point, fired } = shot.current
      lastStrike = held && !reduced.matches ? now : Math.max(lastStrike, fired)
      const age = now - lastStrike
      const settling = !held && age <= 450
      const animate = !reduced.matches && (!handheld.matches || held || settling)
      playback(animate)
      if (!gpu) {
        if (settling) schedule()
        return
      }
      if (!held && !reduced.matches && fired === drawnStrike && now - previous < 32) {
        schedule()
        return
      }
      drawnStrike = fired
      const elapsed = now - fired
      const dt = reduced.matches || !previous ? 0 : Math.min((now - previous) / 1000, 0.067)
      previous = now
      if (held && !reduced.matches) interior.strike(point, dt * 1.6)
      const strength = held ? 1 : reduced.matches ? Number(elapsed < 300) : Math.max(0, Math.min(1, (380 - age) / 290))
      interior.step(dt)
      gpu.draw(interior, clip, point, strength, reduced.matches)
      if (lastStrike > lastSave && !held && age > 450) {
        interior.save()
        lastSave = now
      }
      if (animate || settling) schedule()
      else previous = 0
    }
    function schedule() {
      if (!frame && !document.hidden && !suspended.current) frame = requestAnimationFrame(draw)
    }
    redraw.current = schedule
    function sync() {
      previous = 0
      if (document.hidden || suspended.current) {
        playback(false)
        cancelAnimationFrame(frame)
        frame = 0
        release()
        if (document.hidden) interior.save()
        return
      }
      init()
      schedule()
    }
    const image = new Image()
    const empty = new Image()
    function init() {
      try {
        if (gpu || document.hidden || !empty.complete || !image.complete || !empty.naturalWidth || !image.naturalWidth) return
        gpu = crystalMaterial(surface, image, empty)
        schedule()
      } catch (error) {
        console.warn('Quartz shader unavailable', error)
      }
    }
    function lost(event: Event) {
      event.preventDefault()
      gpu = null
    }
    const stopObserving = observeSize(schedule, surface)
    const events = new AbortController()
    const { signal } = events
    surface.addEventListener('webglcontextlost', lost, { signal })
    surface.addEventListener('webglcontextrestored', init, { signal })
    empty.addEventListener('load', init, { signal })
    empty.src = shell
    image.addEventListener('load', init, { signal })
    image.src = still
    syncPlayback.current = sync
    sync()
    reduced.addEventListener('change', sync, { signal })
    handheld.addEventListener('change', sync, { signal })
    document.addEventListener('visibilitychange', sync, { signal })
    window.addEventListener('blur', release, { signal })
    window.addEventListener('pagehide', () => interior.save(), { signal })
    return () => {
      redraw.current = () => {}
      syncPlayback.current = () => {}
      release()
      shot.current.fired = -Infinity
      clip.pause()
      interior.save()
      stopObserving()
      cancelAnimationFrame(frame)
      events.abort()
      if (gpu) gpu.dispose()
    }
  }, [powered])

  return (
    <>
      <svg className="absolute size-full overflow-visible [filter:drop-shadow(0_5px_4px_var(--dark))]" aria-hidden="true" viewBox="0 0 160 218">
        <image href={still} x="16" y="-13" width="130" height="183" preserveAspectRatio="none" />
      </svg>
      <div className={`crystal-motion ${crystalFrame}`}>
        <video className="absolute h-auto motion-reduce:hidden top-[calc(284.5/1218*100%)] left-[calc(284/894*100%)]
          w-[calc(340/894*100%)] [mask-image:radial-gradient(ellipse_closest-side,var(--dark)_86%,transparent)]" aria-hidden="true" ref={video} src={motion} muted loop playsInline preload="none" />
        <div className="crystal-face absolute [inset:2%_12%_43%_13%] grid">
          <Button
            size="row"
            inert={!active}
            className="crystal-tap not-focus-visible:crystal-shot overflow-hidden pointer-events-auto cursor-pointer touch-none select-none border-0 bg-transparent"
            aria-label="Wake the crystal creature"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0 || pointer.current !== null) return
              event.currentTarget.setPointerCapture(event.pointerId)
              pointer.current = event.pointerId
              fire(aim(event))
            }}
            onPointerMove={(event) => {
              if (pointer.current === event.pointerId) fire(aim(event), false)
            }}
            onLostPointerCapture={(event) => {
              if (pointer.current === event.pointerId) release()
            }}
            onClick={(event) => {
              if (event.detail === 0) fire({ x: 50, y: 32 })
            }}
          />
          <canvas ref={canvas} className="crystal-shot absolute inset-0 size-full pointer-events-none" aria-hidden="true" />
        </div>
      </div>
    </>
  )
}
