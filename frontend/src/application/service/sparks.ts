import { renderSparks } from './spark-discharge'
import { liftMs } from './shutter-motor'

export function measureSparks(panel: HTMLElement) {
  const host = panel.parentElement!.querySelector<HTMLElement>('.sv-sparks')!
  const style = getComputedStyle(host)
  const geometry = {
    w: host.clientWidth, h: host.clientHeight,
    hot: style.getPropertyValue('--shine').trim(),
    amber: style.color,
    ember: style.getPropertyValue('--hardware-brass-stripe').trim(),
  }
  return { host, geometry }
}

export function prepareSparks({ host, geometry }: ReturnType<typeof measureSparks>) {
  const options = { start: 0, liftMs, scale: Math.min(2, devicePixelRatio), ...geometry }
  let worker: Worker | undefined
  let cancel: (() => void) | undefined
  let stopped = false
  function stop() {
    if (stopped) return
    stopped = true
    if (worker) worker.terminate()
    if (cancel) cancel()
    host.replaceChildren()
  }
  function fallback() {
    if (stopped) return
    if (worker) worker.terminate()
    worker = undefined
    if (!options.start || cancel) return
    const canvas = document.createElement('canvas')
    host.replaceChildren(canvas)
    cancel = renderSparks(canvas, options, stop)
  }
  const canvas = document.createElement('canvas')
  if (canvas.transferControlToOffscreen && typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./spark.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = stop
      worker.onerror = fallback
      host.append(canvas)
      const surface = canvas.transferControlToOffscreen()
      worker.postMessage(surface, [surface])
    } catch {
      fallback()
    }
  }
  function start(slide: Animation) {
    slide.ready.then(() => {
      if (stopped || slide.startTime === null) return
      options.start = performance.timeOrigin + Number(slide.startTime)
      if (worker) worker.postMessage(options)
      else fallback()
    }, stop)
  }
  return { start, stop }
}
