import { useRef, type PointerEvent } from 'react'

type Point = { x: number; y: number }
const fraction = (offset: number, space: number) => Math.max(0, Math.min(1, offset / Math.max(1, space)))
export const dragSurface = (panel: HTMLElement) => panel.closest('[data-drag-surface]') ?? panel.parentElement!

// The wrapper reserves extra space on the right while docked.
export const cameraBounds = (panel: HTMLElement) => panel.firstElementChild!.getBoundingClientRect()

export function usePanelDrag(place: (position: Point, panel: HTMLElement) => void, dock = false) {
  const drag = useRef<{ panel: HTMLElement; x: number; y: number; start: Point } | null>(null)
  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('button')) return
      if (dock && event.pointerType === 'touch' && (event.target as Element).closest('ul:has(> li:nth-child(2))')) return
      const handle = event.currentTarget
      const panel = dock ? handle : handle.closest<HTMLElement>('.aq-float-slot')!
      const { left, top } = panel.getBoundingClientRect()
      const start = { x: event.clientX, y: event.clientY }
      drag.current = { panel, start, x: start.x - left, y: start.y - top }
      handle.setPointerCapture(event.pointerId)
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const { panel, x, y, start } = drag.current
      if (dock && event.pointerType !== 'touch' && !panel.dataset.floating && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return
      const area = (dock ? dragSurface(panel) : panel.parentElement!).getBoundingClientRect()
      const rect = dock && cameraBounds(panel)
      place({
        x: fraction(event.clientX - area.left - x, area.width - (rect ? rect.width : panel.offsetWidth)),
        y: fraction(event.clientY - area.top - y, area.height - (rect ? rect.height : panel.offsetHeight)),
      }, panel)
    },
    onLostPointerCapture() { drag.current = null },
  }
}
