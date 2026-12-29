import { useRef, type PointerEvent } from 'react'

type Point = { x: number; y: number }
const fraction = (offset: number, space: number) => Math.max(0, Math.min(1, offset / Math.max(1, space)))
export const dragSurface = (panel: HTMLElement) => panel.closest('[data-drag-surface]') ?? panel.parentElement!

export const cameraBounds = (panel: HTMLElement) => panel.firstElementChild!.getBoundingClientRect()

export function usePanelDrag(place: (position: Point, panel: HTMLElement) => void, dock = false) {
  const drag = useRef<{ panel: HTMLElement; x: number; y: number; start: Point; scroll?: 'x' | 'y' } | null>(null)
  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('button')) return
      let scroll: 'x' | 'y' | undefined
      if (dock && event.pointerType === 'touch') {
        const target = event.target as Element
        const list = target.closest('ul')
        if (list && !target.closest('.camera-tile > span')) {
          if (list.scrollWidth > list.clientWidth) scroll = 'x'
          else if (list.scrollHeight > list.clientHeight) scroll = 'y'
        }
      }
      const handle = event.currentTarget
      const panel = dock ? handle : handle.closest<HTMLElement>('.aq-float-slot')!
      const { left, top } = panel.getBoundingClientRect()
      const start = { x: event.clientX, y: event.clientY }
      drag.current = { panel, start, scroll, x: start.x - left, y: start.y - top }
      handle.setPointerCapture(event.pointerId)
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const { panel, x, y, start } = drag.current
      if (drag.current.scroll) {
        const dx = Math.abs(event.clientX - start.x)
        const dy = Math.abs(event.clientY - start.y)
        if (Math.max(dx, dy) < 5) return
        if (drag.current.scroll === (dx > dy ? 'x' : 'y')) {
          drag.current = null
          return
        }
        drag.current.scroll = undefined
      }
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
