import { observeSize } from '../../lib/observe-size'
import { bindTouchTap, type Send, type TouchTap } from './use-control-pad'

type Point = { x: number; y: number }
type View = Point & { scale: number }

function gesture(points: Map<number, Point>) {
  const [first, second] = points.values()
  if (!first) return
  if (!second) return { ...first, distance: 0 }
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
    distance: Math.hypot(first.x - second.x, first.y - second.y),
  }
}

function bound(offset: number, fitted: number, available: number, scale: number) {
  const margin = (available - fitted) / 2
  const enlarged = fitted * scale
  if (enlarged <= available) return (fitted - enlarged) / 2
  return Math.max(available - margin - enlarged, Math.min(-margin, offset))
}

export function bindZoom(pad: HTMLDivElement, send: Send | undefined, onTouchTap?: TouchTap) {
  const video = pad.querySelector('video')
  const stage = pad.parentElement
  if (!video || !stage) return
  const points = new Map<number, Point>()
  const listeners = new AbortController()
  const { signal } = listeners
  const touchTap = bindTouchTap(pad, signal, onTouchTap)
  let view: View = { x: 0, y: 0, scale: 1 }
  let before: ReturnType<typeof gesture>
  let mode: 'pending' | 'scroll' | 'zoom' | 'pan' | 'done' = 'pending'
  let frame: number | undefined

  function draw(next: View) {
    if (!video || !stage) return
    view = {
      x: bound(next.x, pad.offsetWidth, stage.clientWidth, next.scale),
      y: bound(next.y, pad.offsetHeight, stage.clientHeight, next.scale),
      scale: next.scale,
    }
    video.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`
  }

  function point(event: MouseEvent) {
    const rect = pad.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  function zoomAt(from: Point, to: Point, factor: number) {
    const scale = Math.max(1, view.scale * factor)
    if (!Number.isFinite(scale)) return
    const ratio = scale / view.scale
    draw({ scale, x: to.x - (from.x - view.x) * ratio, y: to.y - (from.y - view.y) * ratio })
  }

  function update() {
    frame = undefined
    const after = gesture(points)
    if (!before || !after || mode === 'done') return
    const dx = before.x - after.x
    const dy = before.y - after.y
    if (mode === 'pending') {
      const travel = Math.hypot(dx, dy)
      const spread = Math.abs(after.distance - before.distance)
      if (Math.max(travel, spread) < 8) return
      if (points.size === 2) mode = !send || spread > travel ? 'zoom' : 'scroll'
      else mode = view.scale > 1 || !send ? 'pan' : 'scroll'
    }
    if (mode === 'scroll' && send && (dx || dy)) {
      const clamp = (n: number) => Math.min(1, Math.max(0, n))
      const x = clamp((after.x - view.x) / (pad.offsetWidth * view.scale))
      const y = clamp((after.y - view.y) / (pad.offsetHeight * view.scale))
      send({ type: 'scroll_normalized', data: { x, y, dx: dx / view.scale, dy: dy / view.scale } })
    } else if (mode === 'zoom' || mode === 'pan') {
      zoomAt(before, after, before.distance ? after.distance / before.distance : 1)
    }
    before = after
  }

  function reset() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    for (const id of points.keys()) if (pad.hasPointerCapture(id)) pad.releasePointerCapture(id)
    points.clear()
    before = undefined
  }

  video.style.transformOrigin = '0 0'
  const resize = observeSize(() => draw(view), pad, stage)
  window.addEventListener('blur', reset, { signal })
  document.addEventListener('visibilitychange', reset, { signal })
  video.addEventListener('pause', reset, { signal })
  pad.addEventListener('wheel', event => {
    if (!event.ctrlKey) return
    event.preventDefault()
    const center = point(event)
    zoomAt(center, center, Math.exp(-event.deltaY / 100))
  }, { signal, passive: false })
  pad.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || event.button || points.size >= 2) return
    points.set(event.pointerId, point(event))
    before = gesture(points)
    mode = 'pending'
  }, { signal })
  pad.addEventListener('pointermove', event => {
    if (!points.has(event.pointerId)) return
    points.set(event.pointerId, point(event))
    frame ??= requestAnimationFrame(update)
  }, { signal })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    pad.addEventListener(type, event => {
      if (!points.has(event.pointerId)) return
      if (type !== 'pointerup') return reset()
      if (frame !== undefined) cancelAnimationFrame(frame)
      points.set(event.pointerId, point(event))
      update()
      const tap = mode === 'pending' && points.size === 1
      points.delete(event.pointerId)
      mode = 'done'
      if (!tap || !send) return
      const rect = video.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width
      const y = (event.clientY - rect.top) / rect.height
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) {
        send({ type: 'click_normalized', data: { x, y, btn: 1 } })
        touchTap({ x, y })
      }
    }, { signal })
  }
  return () => {
    listeners.abort()
    resize()
    reset()
    video.style.transform = ''
    video.style.transformOrigin = ''
  }
}
