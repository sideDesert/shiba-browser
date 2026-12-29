import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { cameraBounds, dragSurface } from './panel-drag'
import type { CameraSize } from './camera-geometry'
import { observeSize } from '../../lib/observe-size'
import { cameraRange, cameraShare, cameraWidth } from './camera-size'

function limits() {
  return typeof window === 'undefined' ? cameraRange(1280, 800) : cameraRange(window.innerWidth, window.innerHeight, matchMedia('(any-pointer: coarse)').matches)
}

export function useCameraSize(list: RefObject<HTMLUListElement | null>, present: boolean, expanded: boolean, pinned?: string) {
  const [share, resize] = useState<number>()
  const [range, setRange] = useState(limits)
  const width = cameraWidth(range, share)
  const [box, setBox] = useState<CameraSize>()
  const minimum = range.handheld
    ? expanded ? { width: 216, height: 154 } : { width: 194, height: 86 }
    : { width: 200, height: 148 }
  const pinching = useRef(false)
  useLayoutEffect(() => {
    if (!present) return setBox(undefined)
    const update = () => {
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
    let original: CameraSize | undefined
    function span(touches: TouchList) {
      const [a, b] = touches
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    }
    function start(event: TouchEvent) {
      if (panel.hasAttribute('data-revealed')) return
      if (event.touches.length !== 2 || Array.from(event.touches).some(t => !panel.contains(t.target as Node))) return
      original = panel.hasAttribute('data-sized') ? cameraBounds(panel) : undefined
      const style = getComputedStyle(panel)
      const current = parseFloat(style.getPropertyValue(range.portrait || range.handheld ? '--camera-tile-width' : '--camera-width'))
      scale = (original ? 1 : current) / Math.max(1, span(event.touches))
      pinching.current = true
      if (event.cancelable) event.preventDefault()
    }
    function move(event: TouchEvent) {
      if (!pinching.current || event.touches.length !== 2) return
      if (event.cancelable) event.preventDefault()
      const factor = span(event.touches) * scale
      if (!original) return resize(cameraShare(range, factor))
      const area = dragSurface(panel).getBoundingClientRect()
      setBox({
        width: Math.min(area.width, Math.max(minimum.width, original.width * factor)),
        height: Math.min(area.height, Math.max(minimum.height, original.height * factor)),
      })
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
  }, [list, present, range, minimum.width, minimum.height])

  const style = (range.handheld ? {
    '--camera-tile-width': width + 'px',
    '--camera-width': width * (range.portrait ? 2 : 1) + 74 + 'px',
  } : { [range.portrait ? '--camera-tile-width' : '--camera-width']: width + 'px' }) as CSSProperties
  if (box) Object.assign(style, {
    '--panel-width': Math.max(minimum.width, box.width) + 'px',
    '--panel-height': Math.max(minimum.height, box.height) + 'px',
  })
  return { box, setBox, minimum, style, pinching, share, resize, handheld: range.handheld }
}
