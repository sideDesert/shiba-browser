import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { FullScreenIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'

type Point = { x: number; y: number }
type Box = Point & { width: number }
const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max))
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const corners = {
  nw: 'top-0 left-0 cursor-nwse-resize',
  ne: 'top-0 right-0 cursor-nesw-resize',
  sw: 'bottom-0 left-0 cursor-nesw-resize',
  se: 'bottom-0 right-0 cursor-nwse-resize',
}

function gestures(panel: HTMLElement) {
  const area = panel.parentElement!
  const pointers = new Map<number, Point>()
  let width = 0, height = 0, chrome = 0
  const ratio = 5 / 8
  let box: Box = { x: 0, y: 0, width: 0 }
  let start = box
  let origin: Point = box
  let span = 0
  let corner = ''
  let frame = 0
  let paintedWidth = 0
  let bounds: DOMRect
  const panelHeight = (w: number) => w * ratio + chrome
  function size(w: number, maxWidth = width, maxHeight = height) {
    return Math.min(Math.max(128, w), maxWidth, (maxHeight - chrome) / ratio)
  }
  function paint() {
    frame = 0
    if (paintedWidth !== box.width) {
      panel.style.width = box.width + 'px'
      paintedWidth = box.width
    }
    panel.style.transform = 'translate3d(' + box.x + 'px,' + box.y + 'px,0)'
  }
  function place(x: number, y: number, w: number) {
    box = { x: clamp(x, width - w), y: clamp(y, height - panelHeight(w)), width: w }
    if (!frame) frame = requestAnimationFrame(paint)
  }
  function measure() {
    if (!area.clientWidth || !area.clientHeight) return
    bounds = area.getBoundingClientRect()
    width = bounds.width
    height = bounds.height
    const rect = panel.getBoundingClientRect()
    chrome = rect.height - rect.width * ratio
    const w = size(box.width || Math.min(210, width * .48))
    place(box.width ? box.x : (width - w) * .95, box.width ? box.y : (height - panelHeight(w)) * .48, w)
    reset()
  }
  function reset() {
    start = box
    const [a, b] = pointers.values()
    if (!a) return
    origin = b ? midpoint(a, b) : a
    span = b ? Math.max(1, distance(a, b)) : 0
  }
  const point = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY })
  function down(event: PointerEvent) {
    const target = event.target as Element
    if (event.button !== 0 || pointers.size >= 2 || target.closest('button')) return
    corner = event.pointerType === 'touch' ? '' : target.getAttribute('data-corner') ?? ''
    if (pointers.size === 1) bounds = area.getBoundingClientRect()
    panel.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, point(event))
    reset()
  }
  function move(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) return
    pointers.set(event.pointerId, point(event))
    const [a, b] = pointers.values()
    if (b) {
      const center = midpoint(a, b)
      const w = size(start.width * distance(a, b) / span)
      const scale = w / start.width
      place(start.x + center.x - origin.x + (origin.x - bounds.left - start.x) * (1 - scale),
        start.y + center.y - origin.y + (origin.y - bounds.top - start.y - chrome) * (1 - scale), w)
      return
    }
    const dx = a.x - origin.x, dy = a.y - origin.y
    if (!corner) return place(start.x + dx, start.y + dy, start.width)
    const west = corner.includes('w'), north = corner.includes('n')
    const right = start.x + start.width, bottom = start.y + panelHeight(start.width)
    const delta = ((west ? -dx : dx) + (north ? -dy : dy) * ratio) / (1 + ratio * ratio)
    const w = size(start.width + delta, west ? right : width - start.x, north ? bottom : height - start.y)
    place(west ? right - w : start.x, north ? bottom - panelHeight(w) : start.y, w)
  }
  function end(event: PointerEvent) {
    if (pointers.delete(event.pointerId)) reset()
  }
  const observer = new ResizeObserver(measure)
  observer.observe(area)
  measure()
  panel.addEventListener('pointerdown', down)
  panel.addEventListener('pointermove', move)
  panel.addEventListener('pointerup', end)
  panel.addEventListener('pointercancel', end)
  panel.addEventListener('lostpointercapture', end)
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
    panel.removeEventListener('pointerdown', down)
    panel.removeEventListener('pointermove', move)
    panel.removeEventListener('pointerup', end)
    panel.removeEventListener('pointercancel', end)
    panel.removeEventListener('lostpointercapture', end)
  }
}

export function FloatingScreening({ title, restore, children }: { title: string; restore: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => gestures(panel.current!), [])
  return <div className="pointer-events-none absolute inset-0 z-30">
    <div ref={panel} role="group" aria-label="Floating screening"
      className="pointer-events-auto absolute left-0 top-0 w-[min(48%,210px)] touch-none cursor-grab select-none overflow-hidden rounded-lg active:cursor-grabbing
        shadow-[0_5px_20px_var(--lounge-shadow),0_1px_3px_var(--hardware-shade-85)]">
      <div className="shiba-faceplate [background:var(--faceplate-texture)] flex flex-col overflow-hidden rounded-lg border border-(--lounge-case-edge)">
        <div className="flex h-[26px] shrink-0 items-center gap-1 px-(--space-4) text-[length:var(--type-label)] text-(--lounge-video-ink)">
          <span title={title} className="min-w-0 flex-1 truncate text-center font-semibold">{title}</span>
          <Button size="video-tile" aria-label="Return to screening" title="Return to screening" onClick={restore}>
            <FullScreenIcon size={14} />
          </Button>
        </div>
        <div className="aspect-[8/5] overflow-hidden bg-(--lounge-video) [&_video]:pointer-events-none [&_video]:size-full [&_video]:object-contain">{children}</div>
      </div>
      {Object.entries(corners).map(([id, position]) =>
        <span key={id} aria-hidden data-corner={id} className={'absolute size-(--space-12) pointer-coarse:hidden ' + position} />)}
    </div>
  </div>
}
