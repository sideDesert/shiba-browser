import { observeSize } from '../../lib/observe-size'
import type { Send } from './use-control-pad'

export function watchBrowserSize(stage: HTMLElement, send: Send, keyboard: HTMLTextAreaElement | null) {
  let timer: number | undefined
  let lastWidth = 0, lastHeight = 0
  let width = 0, height = 0
  const viewport = window.visualViewport
  let covered = false
  let fullHeight = window.innerHeight
  let fullWidth = window.innerWidth

  function fit() {
    window.clearTimeout(timer)
    if (!width || !height || keyboard === document.activeElement) return
    const scale = Math.min(1920 / width, 1920 / height, Math.sqrt(1920 * 1080 / (width * height)),
      Math.max(1, 390 / width, 240 / height))
    const w = Math.max(390, 2 * Math.floor(width * scale / 2))
    const h = Math.max(240, 2 * Math.floor(height * scale / 2))
    if (w === lastWidth && h === lastHeight) return
    timer = window.setTimeout(() => {
      if (document.hidden) return
      lastWidth = w
      lastHeight = h
      send({ type: 'resize', data: { width: w, height: h } })
    }, 200)
  }

  function focus() {
    window.clearTimeout(timer)
    fullHeight = window.innerHeight
    fullWidth = window.innerWidth
    covered = false
    checkKeyboard()
  }
  function checkKeyboard() {
    if (!keyboard || keyboard !== document.activeElement || !viewport || viewport.scale !== 1) return
    const baseline = fullWidth === window.innerWidth ? fullHeight : window.innerHeight
    if (baseline - viewport.height > 120) covered = true
    else if (covered) keyboard.blur()
  }
  const listeners = new AbortController()
  const { signal } = listeners
  document.addEventListener('visibilitychange', fit, { signal })
  if (keyboard) {
    keyboard.addEventListener('focus', focus, { signal })
    keyboard.addEventListener('blur', () => {
      if (!covered || !lastWidth || fullWidth !== window.innerWidth) fit()
    }, { signal })
    if (viewport) viewport.addEventListener('resize', checkKeyboard, { signal })
  }
  const stop = observeSize(([{ contentRect }]) => {
    width = contentRect.width
    height = contentRect.height
    fit()
  }, stage)
  return () => {
    listeners.abort()
    stop()
    window.clearTimeout(timer)
  }
}
