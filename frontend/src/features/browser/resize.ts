import { observeSize } from '../../lib/observe-size'
import type { Send } from './use-control-pad'

export function watchBrowserSize(stage: HTMLElement, send: Send) {
  let timer: number | undefined
  let lastWidth = 0, lastHeight = 0
  const stop = observeSize(([{ contentRect: { width, height } }]) => {
    window.clearTimeout(timer)
    if (!width || !height) return
    const scale = Math.min(1920 / width, 1920 / height, Math.sqrt(1920 * 1080 / (width * height)),
      Math.max(1, 390 / width, 240 / height))
    const w = Math.max(390, 2 * Math.floor(width * scale / 2))
    const h = Math.max(240, 2 * Math.floor(height * scale / 2))
    if (w === lastWidth && h === lastHeight) return
    timer = window.setTimeout(() => {
      lastWidth = w
      lastHeight = h
      send({ type: 'resize', data: { width: w, height: h } })
    }, 200)
  }, stage)
  return () => {
    stop()
    window.clearTimeout(timer)
  }
}
