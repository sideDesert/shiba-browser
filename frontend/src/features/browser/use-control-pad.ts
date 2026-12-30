type Point = { x: number; y: number }
export type TouchTap = (point: Point) => void
type Scroll = Point & { dx: number; dy: number }
export type ControlPadInput =
  | { type: 'resize'; data: { width: number; height: number } }
  | { type: 'mouse_move_normalized'; data: Point }
  | { type: 'mouse_down_normalized' | 'mouse_up_normalized' | 'click_normalized'; data: Point & { btn: number } }
  | { type: 'scroll_normalized'; data: Scroll }
  | { type: 'key_press'; data: { key: string; mod: string[] } }
  | { type: 'clipboard_copy' }
  | { type: 'clipboard_paste'; data: { text: string } }

export type Send = (input: ControlPadInput) => void

export function bindTouchTap(element: HTMLElement, signal: AbortSignal, onTouchTap?: TouchTap) {
  let pending: Point | undefined
  if (onTouchTap) {
    element.addEventListener('pointerdown', () => { pending = undefined }, { signal })
    element.addEventListener('click', event => {
      const point = pending
      pending = undefined
      if (point && event.isTrusted && event.detail > 0) onTouchTap(point)
    }, { signal })
  }
  return (point: Point) => { pending = point }
}

export function paste(event: ClipboardEvent, send: Send) {
  event.preventDefault()
  const text = event.clipboardData && event.clipboardData.getData('text/plain')
  if (text) send({ type: 'clipboard_paste', data: { text } })
}

type EscapeKeyboard = { lock(keys: string[]): Promise<void>; unlock(): void }

export function escapeLock(keyboard?: EscapeKeyboard) {
  let lock: Promise<void> | undefined
  return (active: boolean) => {
    if (!keyboard || active === !!lock) return
    if (!active) {
      lock = undefined
      keyboard.unlock()
      return
    }
    const request = keyboard.lock(['Escape'])
    lock = request
    void request.catch(() => { if (lock === request) lock = undefined })
  }
}

export function bindControls(element: HTMLDivElement, send: Send) {
  const listeners = new AbortController()
  const { signal } = listeners
  let drag: { id: number; btn: number; position: Point } | undefined
  const video = element.querySelector('video')
  const surface = video ?? element
  let frame: number | undefined
  let move: Point | undefined
  let scroll: Scroll | undefined

  function reset() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = move = scroll = undefined
    release()
  }

  function schedule() {
    if (document.hidden || (video && video.srcObject && video.paused)) return reset()
    frame ??= requestAnimationFrame(() => {
      frame = undefined
      if (scroll && (scroll.dx || scroll.dy)) send({ type: 'scroll_normalized', data: scroll })
      if (move) send({ type: 'mouse_move_normalized', data: move })
      scroll = move = undefined
    })
  }

  function position({ clientX, clientY }: MouseEvent) {
    const { left, top, width, height } = surface.getBoundingClientRect()
    if (!width || !height) return
    const clamp = (n: number) => Math.min(1, Math.max(0, n))
    return { x: clamp((clientX - left) / width), y: clamp((clientY - top) / height) }
  }

  function queueScroll(point: Point, dx: number, dy: number) {
    if (!dx && !dy) return
    move = undefined
    if (scroll) {
      dx += scroll.dx
      dy += scroll.dy
    }
    scroll = { ...point, dx, dy }
    schedule()
  }

  element.addEventListener('wheel', event => {
    if (event.ctrlKey) return
    const point = position(event)
    if (!point) return
    event.preventDefault()
    const page = event.deltaMode === WheelEvent.DOM_DELTA_PAGE
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : 1
    queueScroll(point, event.deltaX * (page ? element.clientWidth : unit), event.deltaY * (page ? element.clientHeight : unit))
  }, { signal, passive: false })

  element.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse') return
    if (event.button > 2 || drag) return
    const point = position(event)
    if (!point) return
    event.preventDefault()
    move = undefined
    element.focus({ preventScroll: true })
    element.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, btn: event.button + 1, position: point }
    send({ type: 'mouse_down_normalized', data: { ...point, btn: drag.btn } })
  }, { signal })

  function motion(event: PointerEvent) {
    if (event.pointerType === 'mouse') {
      move = position(event)
      if (drag && move) drag.position = move
      if (move) schedule()
    }
  }

  function release(event?: PointerEvent) {
    const up = event && event.type === 'pointerup'
    if (!drag || (event && drag.id !== event.pointerId)) return
    const { id, btn, position: last } = drag
    drag = move = undefined
    send({ type: 'mouse_up_normalized', data: { ...(up ? position(event) ?? last : last), btn } })
    if (element.hasPointerCapture(id)) element.releasePointerCapture(id)
  }

  element.addEventListener('pointermove', motion, { signal })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) element.addEventListener(type, release, { signal })
  element.addEventListener('pointerleave', () => { move = undefined }, { signal })
  element.addEventListener('contextmenu', event => event.preventDefault(), { signal })
  window.addEventListener('blur', reset, { signal })
  element.addEventListener('blur', reset, { signal })
  document.addEventListener('visibilitychange', reset, { signal })
  if (video) video.addEventListener('pause', reset, { signal })
  element.addEventListener('keydown', event => keyDown(event, element, send), { signal })
  element.addEventListener('paste', event => paste(event, send), { signal })

  const keyboard = (navigator as Navigator & { keyboard?: EscapeKeyboard }).keyboard
  const lock = escapeLock(keyboard)
  function syncKeyboard() {
    const full = document.fullscreenElement
    lock(!!full && full.contains(element) && document.activeElement === element)
  }
  syncKeyboard()
  document.addEventListener('fullscreenchange', syncKeyboard, { signal })
  for (const type of ['focus', 'blur']) element.addEventListener(type, syncKeyboard, { signal })
  return () => {
    listeners.abort()
    lock(false)
    reset()
  }
}

function keyDown(event: KeyboardEvent, element: HTMLElement, send: Send) {
  const { key, metaKey, ctrlKey, altKey, shiftKey } = event
  if (key === 'Escape' && shiftKey) {
    event.preventDefault()
    event.stopPropagation()
    return element.blur()
  }
  if (event.isComposing || ['Alt', 'AltGraph', 'Control', 'Dead', 'Meta', 'Shift', 'Unidentified'].includes(key)) return
  const shortcut = (ctrlKey || metaKey) && !altKey
  if (shortcut && !shiftKey && key.toLowerCase() === 'v') return
  event.preventDefault()
  if (shortcut && !shiftKey && key.toLowerCase() === 'c') {
    if (!event.repeat) send({ type: 'clipboard_copy' })
    return
  }
  if (shortcut && ['=', '+', '-', '0'].includes(key)) {
    return send({ type: 'key_press', data: { key: key === '+' ? '=' : key, mod: ['Control'] } })
  }
  if (key === 'Escape') event.stopPropagation()
  const mod = []
  if (ctrlKey) mod.push('Control')
  if (altKey) mod.push('Alt')
  if (metaKey) mod.push('Meta')
  if (shiftKey && (mod.length || [...key].length !== 1)) mod.push('Shift')
  send({ type: 'key_press', data: { key, mod } })
}
