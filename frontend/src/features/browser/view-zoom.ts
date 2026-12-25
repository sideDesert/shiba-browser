import { observeSize } from '../../lib/observe-size'
import type { Send } from './use-control-pad'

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

export function bindZoom(pad: HTMLDivElement, send?: Send) {
  const video = pad.querySelector('video')
  const stage = pad.parentElement
  if (!video || !stage) return
  const points = new Map<number, Point>()
  const listeners = new AbortController()
  const { signal } = listeners
  let view: View = { x: 0, y: 0, scale: 1 }
  let tap: number | undefined

  function draw(next: View) {
    if (!video || !stage) return
    view = {
      x: bound(next.x, pad.offsetWidth, stage.clientWidth, next.scale),
      y: bound(next.y, pad.offsetHeight, stage.clientHeight, next.scale),
      scale: next.scale,
    }
    video.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`
  }

  function point(event: PointerEvent) {
    const rect = pad.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  video.style.transformOrigin = '0 0'
  const resize = observeSize(() => draw(view), pad, stage)
  pad.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || points.size >= 2) return
    pad.setPointerCapture(event.pointerId)
    tap = points.size ? undefined : event.pointerId
    points.set(event.pointerId, point(event))
  }, { signal })
  pad.addEventListener('pointermove', event => {
    if (!points.has(event.pointerId)) return
    const before = gesture(points)!
    const next = point(event)
    if (tap === event.pointerId && Math.hypot(next.x - before.x, next.y - before.y) < 8) return
    tap = undefined
    points.set(event.pointerId, next)
    const after = gesture(points)!
    const scale = before.distance ? Math.max(1, Math.min(4, view.scale * after.distance / before.distance)) : view.scale
    const ratio = scale / view.scale
    draw({ scale, x: after.x - (before.x - view.x) * ratio, y: after.y - (before.y - view.y) * ratio })
  }, { signal })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    pad.addEventListener(type, event => {
      points.delete(event.pointerId)
      if (tap !== event.pointerId) return
      tap = undefined
      if (!send || type !== 'pointerup') return
      const rect = video.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width
      const y = (event.clientY - rect.top) / rect.height
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) send({ type: 'click_normalized', data: { x, y, btn: 1 } })
    }, { signal })
  }
  return () => {
    listeners.abort()
    resize()
    for (const id of points.keys()) if (pad.hasPointerCapture(id)) pad.releasePointerCapture(id)
    video.style.transform = ''
    video.style.transformOrigin = ''
  }
}
