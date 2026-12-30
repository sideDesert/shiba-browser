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
    let gesture: { pointerId: number; grip: string; side: ResizeHandle; restore?: PointerEvent } | undefined
    const measureBounds = (side: ResizeHandle = gesture ? gesture.side : 'move') => {
      const root = element()
      const parent = root && root.parentElement
      const stage = { left: 0, top: 0, right: parent ? parent.clientWidth : 0, bottom: parent ? parent.clientHeight : 0 }
      const surface = parent && parent.closest<HTMLElement>('[data-drag-surface]')
      if (!parent || !parent.parentElement || !surface) return { stage, limits: stage }
      const lounge = root.dataset.windowVariant === 'lounge'
      if (lounge && root.querySelector('[data-screening=true]')) {
        const origin = parent.getBoundingClientRect()
        const area = surface.getBoundingClientRect()
        return { stage, limits: { left: area.left - origin.left, top: area.top - origin.top, right: area.right - origin.left, bottom: area.bottom - origin.top } }
      }
      if (lounge && side === 'move') return { stage, limits: stage }
      const workspace = parent.parentElement.getBoundingClientRect()
      const area = surface.getBoundingClientRect()
      const limits = {
        left: area.left - workspace.left,
        top: area.top - workspace.top,
        right: lounge ? area.right - parent.getBoundingClientRect().left : stage.right + area.right - workspace.right,
        bottom: stage.bottom + area.bottom - workspace.bottom,
      }
      return { stage, limits }
    }
    let dragBounds: ReturnType<typeof measureBounds> | undefined
    let pointerType = ''
    const geometry = () => dragBounds ?? measureBounds()
    const bounds = () => geometry().limits
    const minimum = () => {
      const { left, top, right, bottom } = bounds()
      return {
        width: Math.min(right - left, context.options().minWidth),
        height: Math.min(bottom - top, context.options().minHeight),
      }
    }
    function fit(box: ResizeBox, area: ReturnType<typeof bounds>): ResizeBox {
      const { left, top, right, bottom } = area
      const width = Math.min(right - left, Math.max(context.options().minWidth, box.width))
      const height = Math.min(bottom - top, Math.max(context.options().minHeight, box.height))
      return { width, height, x: Math.max(left, Math.min(box.x, right - width)), y: Math.max(top, Math.min(box.y, bottom - height)) }
    }
    let preferred: { box: ResizeBox; insideStage: boolean } | undefined
    function place(box: ResizeBox) {
      const { stage, limits } = geometry()
      const next = fit(box, limits)
      const root = element()
      if (root && root.parentElement && root.dataset.windowVariant === 'lounge') {
        const { right, bottom } = stage
        const insideStage = next.x >= 0 && next.y >= 0 && next.x + next.width <= right && next.y + next.height <= bottom
        preferred = { box: next, insideStage }
      }
      context.store.set({ box: next })
    }
    const resize = createResize(context, {
      boxes: state => state.box ? { frame: state.box } : {} as Record<string, ResizeBox>,
      draft: 'draft',
      set: boxes => {
        place(boxes.frame)
        if (!gesture) dragBounds = undefined
        return true
      },
      min: minimum, bounds,
      largeStep: () => 16,
      disabled: () => context.options().maximized,
      label: () => context.options().title,
    })
    function prepare(side: ResizeHandle) {
      const el = element()
      if (!el || context.options().maximized || !el.offsetWidth) return false
      dragBounds = measureBounds(side)
      if (!context.store.get().box) {
        place({ x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight })
      }
      return true
    }
    return {
      resize,
      start(event: PointerEvent, side: ResizeHandle, handle: HTMLElement, grip: string) {
        if (event.defaultPrevented || event.button !== 0 || !event.isPrimary) return
        if (context.store.get().draft && pointerType !== event.pointerType) return
        if (gesture && gesture.pointerId !== event.pointerId) {
          const owner = context.element('grip', gesture.grip)
          if (owner && owner.hasPointerCapture(gesture.pointerId)) return
        }
        dragBounds = undefined
        gesture = undefined
        const restore = side === 'move' && context.options().maximized && context.options().onDragRestore
        if (!restore && !prepare(side)) return
        try {
          handle.setPointerCapture(event.pointerId)
        } catch (error) {
          dragBounds = undefined
          if (error instanceof DOMException && error.name === 'NotFoundError') return
          throw error
        }
        pointerType = event.pointerType
        gesture = { pointerId: event.pointerId, grip, side }
        if (restore) gesture.restore = event
        else resize.pointerdown(event, 'frame', side, handle)
      },
      restore(event: PointerEvent, handle: HTMLElement) {
        if (!gesture || !gesture.restore) return
        const start = gesture.restore
        if (start.pointerId !== event.pointerId || !handle.hasPointerCapture(event.pointerId)) return
        if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 5) return
        delete gesture.restore
        const rect = handle.getBoundingClientRect()
        const anchorX = (start.clientX - rect.left) / rect.width
        const anchorY = start.clientY - rect.top
        const { onDragRestore } = context.options()
        if (onDragRestore) onDragRestore()
        if (!prepare('move')) {
          gesture = undefined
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
        if (!gesture || gesture.pointerId !== event.pointerId) return
        gesture = undefined
        if (!context.store.get().draft) dragBounds = undefined
      },
      key(event: KeyboardEvent, side: ResizeHandle) {
        if (!event.key.startsWith('Arrow')) return
        const previousBounds = dragBounds
        if (prepare(side) && resize.keydown(event, 'frame', side)) event.stopPropagation()
        dragBounds = previousBounds
      },
      watch(el: HTMLElement) {
        const parent = el.parentElement
        if (!parent) return
        return observeSize(() => {
          const { box, draft } = context.store.get()
          if (!box) return
          const { stage, limits } = measureBounds(draft ? draft.handle : undefined)
          if (!stage.right || !stage.bottom) return
          if (dragBounds) dragBounds = gesture || draft ? { stage, limits } : undefined
          const next = preferred ? fit(preferred.box, preferred.insideStage ? stage : limits) : fit(box, limits)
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
        pointerdown: (event, { el, api, props }) => { if (el) api.start(event, props.side, el, props.id) },
        pointermove: (event, { el, api }) => { if (el) api.restore(event, el) },
        lostpointercapture: (event, { api }) => api.release(event),
        keydown: (event, { api, props }) => api.key(event, props.side),
      },
    }),
  }),
})
