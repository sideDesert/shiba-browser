import { observeSize } from '../../lib/observe-size'
import { createResize, definePrimitive, live, type ResizeBox, type ResizeDraft, type ResizeHandle } from '@ui-sdk/core'

type Options = { onDragRestore?: () => void; title: string; maximized: boolean; minWidth: number; minHeight: number }
type State = { box: ResizeBox | null; draft: ResizeDraft | null; maximized: boolean }

export const windowGeometry = definePrimitive({
  name: 'window',
  options: { onDragRestore: 'callback', title: 'string', maximized: 'boolean', minWidth: 'number', minHeight: 'number' },
  state: (options: Options): State => ({ box: null, draft: null, maximized: options.maximized }),
  sync: options => ({ maximized: options.maximized }),
  live: ['draft'],
  api: context => {
    const element = () => context.element('root')
    let gesture: { phase: 'idle' | 'moving' | 'resizing' } | { phase: 'restore'; start: PointerEvent } = { phase: 'idle' }
    const stageBounds = (stage: HTMLElement) => ({ left: 0, top: 0, right: stage.clientWidth, bottom: stage.clientHeight })
    const measureBounds = () => {
      const root = element()
      const stage = root && root.parentElement
      if (!stage) return { left: 0, top: 0, right: 0, bottom: 0 }
      const surface = stage.closest<HTMLElement>('[data-drag-surface]')
      if (!surface || !stage.parentElement) return stageBounds(stage)
      const lounge = root.dataset.windowVariant === 'lounge'
      if (lounge && root.querySelector('[data-screening=true]')) {
        const origin = stage.getBoundingClientRect()
        const area = surface.getBoundingClientRect()
        return { left: area.left - origin.left, top: area.top - origin.top, right: area.right - origin.left, bottom: area.bottom - origin.top }
      }
      if (lounge && gesture.phase !== 'resizing') return stageBounds(stage)
      const workspace = stage.parentElement.getBoundingClientRect()
      const area = surface.getBoundingClientRect()
      return {
        left: area.left - workspace.left,
        top: area.top - workspace.top,
        right: lounge
          ? area.right - stage.getBoundingClientRect().left
          : stage.clientWidth + area.right - workspace.right,
        bottom: stage.clientHeight + area.bottom - workspace.bottom,
      }
    }
    let dragBounds: ReturnType<typeof measureBounds> | undefined
    function bounds() {
      if (gesture.phase !== 'resizing' && gesture.phase !== 'moving') return measureBounds()
      return dragBounds ??= measureBounds()
    }
    const minimum = () => {
      const { left, top, right, bottom } = bounds()
      return {
        width: Math.min(right - left, context.options().minWidth),
        height: Math.min(bottom - top, context.options().minHeight),
      }
    }
    function fit(box: ResizeBox, area = bounds()): ResizeBox {
      const { left, top, right, bottom } = area
      const width = Math.min(right - left, Math.max(context.options().minWidth, box.width))
      const height = Math.min(bottom - top, Math.max(context.options().minHeight, box.height))
      return { width, height, x: Math.max(left, Math.min(box.x, right - width)), y: Math.max(top, Math.min(box.y, bottom - height)) }
    }
    let preferred: { box: ResizeBox; insideStage: boolean } | undefined
    function place(box: ResizeBox) {
      const next = fit(box)
      const root = element()
      if (root && root.dataset.windowVariant === 'lounge' && root.parentElement) {
        const { right, bottom } = stageBounds(root.parentElement)
        const insideStage = next.x >= 0 && next.y >= 0 && next.x + next.width <= right && next.y + next.height <= bottom
        preferred = { box: next, insideStage }
      }
      context.store.set({ box: next })
    }
    const resize = createResize(context, {
      boxes: state => state.box ? { frame: state.box } : {} as Record<string, ResizeBox>,
      draft: 'draft',
      set: boxes => { place(boxes.frame); return true },
      min: minimum, bounds,
      largeStep: () => 16,
      disabled: () => context.options().maximized,
      label: () => context.options().title,
    })
    function prepare() {
      const el = element()
      if (!el || context.options().maximized || !el.offsetWidth) return false
      if (!context.store.get().box) {
        place({ x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight })
      }
      return true
    }
    return {
      resize,
      start(event: PointerEvent, side: ResizeHandle, handle: HTMLElement) {
        if (event.button !== 0 || !event.isPrimary) return
        dragBounds = undefined
        gesture = { phase: side === 'move' ? 'moving' : 'resizing' }
        if (side === 'move' && context.options().maximized && context.options().onDragRestore) {
          gesture = { phase: 'restore', start: event }
          handle.setPointerCapture(event.pointerId)
        } else if (prepare()) resize.pointerdown(event, 'frame', side, handle)
        else gesture = { phase: 'idle' }
      },
      restore(event: PointerEvent, handle: HTMLElement) {
        if (gesture.phase !== 'restore') return
        const { start } = gesture
        if (start.pointerId !== event.pointerId || !handle.hasPointerCapture(event.pointerId)) return
        if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 5) return
        gesture = { phase: 'moving' }
        const rect = handle.getBoundingClientRect()
        const anchorX = (start.clientX - rect.left) / rect.width
        const anchorY = start.clientY - rect.top
        const { onDragRestore } = context.options()
        if (onDragRestore) onDragRestore()
        if (!prepare()) {
          gesture = { phase: 'idle' }
          return
        }
        const restored = handle.getBoundingClientRect()
        const box = context.store.get().box!
        place({ ...box,
          x: box.x + start.clientX - restored.left - restored.width * anchorX,
          y: box.y + start.clientY - restored.top - anchorY,
        })
        resize.pointerdown(start, 'frame', 'move', handle)
      },
      release(event: PointerEvent) {
        dragBounds = undefined
        if (gesture.phase !== 'restore' || gesture.start.pointerId === event.pointerId) gesture = { phase: 'idle' }
      },
      key(event: KeyboardEvent, side: ResizeHandle) {
        if (!event.key.startsWith('Arrow')) return
        const previous = gesture
        dragBounds = undefined
        gesture = { phase: side === 'move' ? 'moving' : 'resizing' }
        if (prepare() && resize.keydown(event, 'frame', side)) event.stopPropagation()
        gesture = previous
      },
      watch(el: HTMLElement) {
        const parent = el.parentElement
        if (!parent) return
        return observeSize(() => {
          dragBounds = undefined
          const box = context.store.get().box
          if (!box || !parent.clientWidth || !parent.clientHeight) return
          const next = preferred ? fit(preferred.box, preferred.insideStage ? stageBounds(parent) : bounds()) : fit(box)
          if (next.x !== box.x || next.y !== box.y || next.width !== box.width || next.height !== box.height) {
            context.store.set({ box: next })
          }
        }, parent, parent.closest('[data-drag-surface]'))
      },
    }
  },
  slots: slot => ({
    root: slot({
      attrs: (state, { api }) => ({
        'data-positioned': state.box ? '' : undefined,
        style: !state.maximized && state.box ? api.resize.boxStyle(state, 'frame') : undefined,
      }),
      live: live((state, { api }) => ({ style: state.maximized ? undefined : api.resize.style(state, 'frame') })),
      bind: (el, { api }) => api.watch(el),
    }),
    grip: slot<{ id: string; side: ResizeHandle }>({
      props: { id: 'string', side: 'string' },
      attrs: (_state, { api, props }) => props.side === 'move' ? {} : api.resize.handleAttrs(props.side),
      on: {
        pointerdown: (event, { el, api, props }) => { if (el) api.start(event, props.side, el) },
        pointermove: (event, { el, api }) => { if (el) api.restore(event, el) },
        lostpointercapture: (event, { api }) => api.release(event),
        keydown: (event, { api, props }) => api.key(event, props.side),
      },
    }),
  }),
})
