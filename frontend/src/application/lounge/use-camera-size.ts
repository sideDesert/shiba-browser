import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { useCameraEdges } from './camera-edges'
import { cameraBounds, dragSurface } from './panel-drag'
import { observeSize } from '../../lib/observe-size'
import { cameraRange, cameraShare, cameraWidth } from './camera-size'

function limits() {
  return typeof window === 'undefined' ? cameraRange(1280, 800) : cameraRange(window.innerWidth, window.innerHeight, matchMedia('(any-pointer: coarse)').matches)
}

export function useCameraSize(list: RefObject<HTMLUListElement | null>, present: boolean, pinned?: string) {
  const [share, resize] = useState<number>()
  const [range, setRange] = useState(limits)
  const width = cameraWidth(range, share)
  const grip = useRef<{ start: number; width: number } | null>(null)
  const [heightLimit, setHeightLimit] = useState<number>()
  const moved = useRef(false)
  const pinching = useRef(false)
  useLayoutEffect(() => {
    if (!present) return
    const update = () => {
      setHeightLimit(undefined)
      edge.current = null
      grip.current = null
      pinching.current = false
      const next = limits()
      setRange(old => old.handheld === next.handheld && old.portrait === next.portrait && old.min === next.min && old.max === next.max && old.initial === next.initial ? old : next)
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [present])

  useLayoutEffect(() => {
    const roster = list.current
    const tile = roster && roster.querySelector('li[data-pinned]')
    if (!roster || !tile) return
    const axis = range.portrait ? 'width' : 'height'
    return observeSize(() => {
      roster.toggleAttribute('data-scroll-pin',
        roster.getBoundingClientRect()[axis] < tile.getBoundingClientRect()[axis] * 2 + 9)
    }, roster, tile)
  }, [list, present, pinned, range.portrait])

  useLayoutEffect(() => {
    if (!list.current) return
    const panel = list.current.closest<HTMLElement>('.camera-dock')!
    let scale = 0
    function span(touches: TouchList) {
      const [a, b] = touches
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    }
    function start(event: TouchEvent) {
      if (panel.hasAttribute('data-revealed')) return
      if (event.touches.length !== 2 || Array.from(event.touches).some(t => !panel.contains(t.target as Node))) return
      const style = getComputedStyle(panel)
      const current = parseFloat(style.getPropertyValue(range.portrait || range.handheld ? '--camera-tile-width' : '--camera-width'))
      scale = current / Math.max(1, span(event.touches))
      pinching.current = true
      if (event.cancelable) event.preventDefault()
    }
    function move(event: TouchEvent) {
      if (!pinching.current || event.touches.length !== 2) return
      if (event.cancelable) event.preventDefault()
      resize(cameraShare(range, span(event.touches) * scale))
    }
    function end(event: TouchEvent) {
      if (!event.touches.length) pinching.current = false
    }
    panel.addEventListener('touchstart', start, { passive: false })
    panel.addEventListener('touchmove', move, { passive: false })
    panel.addEventListener('touchend', end)
    panel.addEventListener('touchcancel', end)
    return () => {
      pinching.current = false
      panel.removeEventListener('touchstart', start)
      panel.removeEventListener('touchmove', move)
      panel.removeEventListener('touchend', end)
      panel.removeEventListener('touchcancel', end)
    }
  }, [list, present, range])

  const { edge, handles, anchor: edgeAnchor } = useCameraEdges(target => {
    const rect = cameraBounds(target.closest<HTMLElement>('.camera-dock')!)
    const count = Math.max(1, list.current ? list.current.childElementCount : 1)
    const scrollable = !!list.current && list.current.scrollHeight > list.current.clientHeight
    return { rect, scrollable, width, ratio: (range.portrait ? 1 : count) / 1.6 }
  }, (next, height) => {
    if (height !== undefined) setHeightLimit(Math.max(range.min, height))
    if (next !== undefined) resize(cameraShare(range, next))
  })

  const coordinate = (e: PointerEvent) => range.portrait ? e.clientY : e.clientX
  const handle = {
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (!e.isPrimary || e.button !== 0) return
      setHeightLimit(undefined)
      moved.current = false
      grip.current = { start: coordinate(e), width }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove(e: PointerEvent<HTMLButtonElement>) {
      if (!grip.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
      const delta = grip.current.start - coordinate(e)
      if (!moved.current && Math.abs(delta) < 4) return
      moved.current = true
      resize(cameraShare(range, grip.current.width + delta * (range.portrait ? 1.6 : 1)))
    },
    onLostPointerCapture() { grip.current = null },
    onClick(e: React.MouseEvent) {
      if (!e.detail || !moved.current) resize(width >= range.max - 1 ? 0 : 1)
    },
    onKeyDown(e: KeyboardEvent) {
      const next = { Home: range.min, End: range.max, ArrowUp: width + 16, ArrowRight: width + 16,
        ArrowDown: width - 16, ArrowLeft: width - 16 }[e.key]
      if (next === undefined) return
      setHeightLimit(undefined)
      e.preventDefault()
      resize(cameraShare(range, next))
    },
  }
  const style = (range.handheld ? {
    '--camera-tile-width': width + 'px',
    '--camera-width': width * (range.portrait ? 2 : 1) + 74 + 'px',
  } : { [range.portrait ? '--camera-tile-width' : '--camera-width']: width + 'px' }) as CSSProperties
  if (heightLimit !== undefined) style.maxHeight = `min(92%, 660px, ${heightLimit}px)`
  function anchor(panel: HTMLElement) {
    if (edge.current) return edgeAnchor(dragSurface(panel).getBoundingClientRect(), cameraBounds(panel))
  }
  return { handle, handles, anchor, heightLimit, style, pinching, share, resize, handheld: range.handheld }
}
