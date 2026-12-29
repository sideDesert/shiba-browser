import { cameraEdges } from './camera-styles'
import { bindDrag } from '@ui-sdk/core'
import { useEffect, useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { observeSize } from '../../lib/observe-size'
import { cameraBounds, dragSurface } from './panel-drag'
import { resizeCamera, type CameraEdge, type CameraSize } from './camera-geometry'

type Props = {
  minimum: CameraSize
  pinching: RefObject<boolean>
  resize: (size: CameraSize, position: { x: number; y: number }, panel: HTMLElement) => void
}

const sides = { n: 'top', e: 'right', w: 'left', s: 'bottom', nw: '', ne: '', sw: '', se: '' }
const edges = Object.keys(cameraEdges) as CameraEdge[]

export function CameraEdges({ minimum, pinching, resize }: Props) {
  const group = useRef<HTMLSpanElement>(null)
  const stop = useRef<() => void>(undefined)
  useEffect(() => {
    const root = group.current!
    const base = root.parentElement!
    const area = dragSurface(base.parentElement!)
    function cancel() {
      if (stop.current) stop.current()
      stop.current = undefined
    }
    function interrupt(event: PointerEvent) {
      if (!event.isPrimary) cancel()
    }
    base.addEventListener('pointerdown', interrupt, true)
    window.addEventListener('resize', cancel)
    const unwatch = observeSize(() => {
      for (const edge of root.querySelectorAll('[role=separator]')) {
        const horizontal = edge.getAttribute('aria-orientation') === 'horizontal'
        const value = horizontal ? base.offsetHeight : base.offsetWidth
        const maximum = horizontal ? area.clientHeight : area.clientWidth
        edge.setAttribute('aria-valuenow', String(value))
        edge.setAttribute('aria-valuemax', String(maximum))
        edge.setAttribute('aria-valuetext', value + ' pixels')
      }
    }, base, area)
    return () => {
      unwatch()
      base.removeEventListener('pointerdown', interrupt, true)
      window.removeEventListener('resize', cancel)
      cancel()
    }
  }, [])

  function measure(target: HTMLElement, edge: CameraEdge) {
    const panel = target.closest<HTMLElement>('.camera-dock')!
    const rect = cameraBounds(panel)
    const area = dragSurface(panel).getBoundingClientRect()
    return (dx: number, dy: number) => {
      const next = resizeCamera(edge, rect, area, minimum, dx, dy)
      resize(next.size, next.position, panel)
    }
  }
  function start(event: ReactPointerEvent<HTMLSpanElement>, edge: CameraEdge) {
    event.stopPropagation()
    if (!event.isPrimary || event.button !== 0 || pinching.current) return
    event.preventDefault()
    if (stop.current) stop.current()
    const apply = measure(event.currentTarget, edge)
    const { clientX, clientY } = event
    stop.current = bindDrag(event.currentTarget, event.nativeEvent, {
      cancelOnEscape: true,
      onMove: ({ x, y }) => {
        if (!pinching.current) apply(x - clientX, y - clientY)
      },
      onEnd: (_, canceled) => {
        stop.current = undefined
        if (canceled && !pinching.current) apply(0, 0)
      },
    })
  }
  function key(event: KeyboardEvent<HTMLSpanElement>, edge: CameraEdge) {
    const step = event.shiftKey ? 16 : 1
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
    if (!(edge === 'n' || edge === 's' ? dy : dx)) return
    event.preventDefault()
    event.stopPropagation()
    measure(event.currentTarget, edge)(dx, dy)
  }

  return <span className="contents" ref={group}>
    {edges.map(edge => <span key={edge} data-edge={edge}
      className={'absolute z-3 touch-none pointer-events-auto focus-visible:outline-2 focus-visible:outline-(--focus-ring) ' + cameraEdges[edge]}
      onPointerDown={event => start(event, edge)}
      {...(sides[edge] ? {
        role: 'separator',
        tabIndex: 0,
        'aria-label': 'Resize participant panel from ' + sides[edge],
        'aria-orientation': edge === 'n' || edge === 's' ? 'horizontal' as const : 'vertical' as const,
        onKeyDown: (event: KeyboardEvent<HTMLSpanElement>) => key(event, edge),
      } : { 'aria-hidden': true })} />)}
  </span>
}

type Measurement = { rect: DOMRect; width: number; ratio: number }

export function useCameraEdges(
  measure: (target: HTMLElement) => Measurement,
  change: (width: number) => void,
) {
  const edge = useRef<Measurement & { x: number; y: number; dx: number; dy: number } | null>(null)
  const edgeHandle = {
    onPointerDown(event: ReactPointerEvent<HTMLSpanElement>) {
      if (!event.isPrimary || event.button !== 0) return
      event.stopPropagation()
      const target = event.currentTarget
      const side = target.dataset.edge!
      edge.current = { ...measure(target), x: event.clientX, y: event.clientY,
        dx: side.includes('w') ? -1 : side.includes('e') ? 1 : 0,
        dy: side.includes('n') ? -1 : side.includes('s') ? 1 : 0 }
      target.setPointerCapture(event.pointerId)
    },
    onPointerMove(event: ReactPointerEvent<HTMLSpanElement>) {
      const start = edge.current
      if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const horizontal = (event.clientX - start.x) * start.dx
      const vertical = (event.clientY - start.y) * start.dy
      const delta = Math.abs(horizontal) > Math.abs(vertical) ? horizontal : vertical / start.ratio
      change(start.width + delta)
    },
    onLostPointerCapture() { edge.current = null },
  }
  function anchor(area: DOMRect, rect: DOMRect) {
    const start = edge.current
    if (!start) return
    const fraction = (offset: number, space: number) => Math.min(1, Math.max(0, offset / Math.max(1, space)))
    return {
      x: fraction(start.rect.left - area.left + (start.rect.width - rect.width) * (1 - start.dx) / 2, area.width - rect.width),
      y: fraction(start.rect.top - area.top + (start.rect.height - rect.height) * (1 - start.dy) / 2, area.height - rect.height),
    }
  }

  const handles = Object.entries(cameraEdges).map(([side, classes]) =>
    <span key={side} aria-hidden data-edge={side} className={'absolute z-2 touch-none ' + classes} {...edgeHandle} />)
  return { handles, anchor, edge }
}
