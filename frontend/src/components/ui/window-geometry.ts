import { createResize, definePrimitive, live, type ResizeBox, type ResizeDraft, type ResizeHandle } from '@ui-sdk/core'

type Options = { title: string; maximized: boolean; minWidth: number; minHeight: number }
type State = { box: ResizeBox | null; draft: ResizeDraft | null; maximized: boolean }

export const windowGeometry = definePrimitive({
  name: 'window',
  options: { title: 'string', maximized: 'boolean', minWidth: 'number', minHeight: 'number' },
  state: (options: Options): State => ({ box: null, draft: null, maximized: options.maximized }),
  sync: options => ({ maximized: options.maximized }),
  live: ['draft'],
  api: context => {
    const element = () => context.element('root')
    const bounds = () => {
      const root = element()
      const stage = root && root.parentElement
      return { left: 0, top: 0, right: stage ? stage.clientWidth : 0, bottom: stage ? stage.clientHeight : 0 }
    }
    const minimum = () => ({
      width: Math.min(bounds().right, context.options().minWidth),
      height: Math.min(bounds().bottom, context.options().minHeight),
    })
    function fit(box: ResizeBox): ResizeBox {
      const { right, bottom } = bounds()
      const min = minimum()
      const width = Math.min(right, Math.max(min.width, box.width))
      const height = Math.min(bottom, Math.max(min.height, box.height))
      return { width, height, x: Math.max(0, Math.min(box.x, right - width)), y: Math.max(0, Math.min(box.y, bottom - height)) }
    }
    const resize = createResize(context, {
      boxes: state => state.box ? { frame: state.box } : {} as Record<string, ResizeBox>,
      draft: 'draft',
      set: boxes => { context.store.set({ box: fit(boxes.frame) }); return true },
      min: minimum, bounds,
      largeStep: () => 16,
      disabled: () => context.options().maximized,
      label: () => context.options().title,
    })
    function prepare() {
      const el = element()
      if (!el || context.options().maximized || !el.offsetWidth) return false
      if (!context.store.get().box) {
        context.store.set({ box: fit({ x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }) })
      }
      return true
    }
    return {
      resize,
      start(event: PointerEvent, side: ResizeHandle, handle: HTMLElement) {
        if (event.button === 0 && event.isPrimary && prepare()) resize.pointerdown(event, 'frame', side, handle)
      },
      key(event: KeyboardEvent, side: ResizeHandle) {
        if (event.key.startsWith('Arrow') && prepare() && resize.keydown(event, 'frame', side)) event.stopPropagation()
      },
      watch(el: HTMLElement) {
        const parent = el.parentElement
        if (!parent) return
        const observer = new ResizeObserver(() => {
          const box = context.store.get().box
          if (box && parent.clientWidth && parent.clientHeight) context.store.set({ box: fit(box) })
        })
        observer.observe(parent)
        return () => observer.disconnect()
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
        keydown: (event, { api, props }) => api.key(event, props.side),
      },
    }),
  }),
})
