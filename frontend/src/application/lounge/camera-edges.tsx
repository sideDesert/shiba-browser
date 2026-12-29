import { useRef, type PointerEvent } from 'react'
import { cameraEdges } from './camera-styles'

type Measurement = { rect: DOMRect; width: number; ratio: number; scrollable?: boolean }

export function useCameraEdges(
  measure: (target: HTMLElement) => Measurement,
  change: (width?: number, height?: number) => void,
) {
  const edge = useRef<Measurement & { x: number; y: number; dx: number; dy: number } | null>(null)
  const edgeHandle = {
    onPointerDown(event: PointerEvent<HTMLSpanElement>) {
      if (!event.isPrimary || event.button !== 0 || event.pointerType === 'touch') return
      event.stopPropagation()
      const target = event.currentTarget
      const side = target.dataset.edge!
      edge.current = { ...measure(target), x: event.clientX, y: event.clientY,
        dx: side.includes('w') ? -1 : side.includes('e') ? 1 : 0,
        dy: side.includes('n') ? -1 : side.includes('s') ? 1 : 0 }
      target.setPointerCapture(event.pointerId)
    },
    onPointerMove(event: PointerEvent<HTMLSpanElement>) {
      const start = edge.current
      if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const horizontal = (event.clientX - start.x) * start.dx
      const vertical = (event.clientY - start.y) * start.dy
      const delta = start.scrollable || Math.abs(horizontal) > Math.abs(vertical) ? horizontal : vertical / start.ratio
      const height = start.scrollable && start.dy ? start.rect.height + vertical : undefined
      change(start.scrollable && !start.dx ? undefined : start.width + delta, height)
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
    <span key={side} aria-hidden data-edge={side} className={'absolute z-2 pointer-coarse:hidden ' + classes} {...edgeHandle} />)
  return { handles, anchor, edge }
}
