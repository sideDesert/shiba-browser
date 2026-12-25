import { glowBrush } from './glow-brush'
import { crtMs } from './shutter-motor'

export function animateCRT(panel: HTMLElement, open: boolean, closedAt: number) {
  const timing: KeyframeAnimationOptions = {
    duration: crtMs,
    direction: open ? 'normal' : 'reverse',
    delay: open ? 0 : closedAt,
    // Keep the desktop dark during the return slide, then release the filter.
    fill: open ? 'none' : 'backwards',
  }
  const offset = (ms: number) => ms / crtMs
  const face = panel.querySelector('.sv-front')!
  const simplifyOpening = open && matchMedia('(pointer: coarse)').matches
  const pulse = (selector: string, ...points: [ms: number, opacity: number][]) =>
    panel.querySelector(selector)!.animate([
      { opacity: 0 }, ...points.map(([ms, opacity]) => ({ offset: offset(ms), opacity })), { opacity: 0 },
    ], timing)
  const frames = [
    { offset: 0, opacity: 1, scale: 1, filter: 'saturate(1) brightness(1)' },
    { offset: offset(80), opacity: 1, scale: 1, filter: 'saturate(.1) brightness(1.32)', easing: 'ease-in' },
    { offset: offset(200), opacity: 1, scale: .035, filter: 'saturate(0) brightness(2)' },
    { offset: offset(220), opacity: 0, scale: .002, filter: 'saturate(0) brightness(3)' },
    { opacity: 0, scale: .002 },
  ]
  const animations = [
    face.animate(frames.map(({ scale, filter, ...frame }) => ({
      ...frame, transform: `scaleY(${scale})`, filter: simplifyOpening ? undefined : filter,
    })), timing),
    pulse('.sv-raster', [36, .34], [98, .28], [188, 0]),
    pulse('.sv-bloom', [65, .08], [158, .68], [200, .92], [220, 0]),
  ]
  if (!open) {
    // Keep three blur radii of dark backdrop on each side of the expanding picture.
    const bounds = frames.map(({ offset, easing, scale }) => ({
      offset, easing, height: `calc(${scale * 100}% + 60px)`,
    }))
    animations.push(panel.querySelector('.sv-bloom')!.animate(bounds, timing))
  }
  return animations
}

export function glowSurface(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const scale = Math.min(2, devicePixelRatio)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  canvas.width = w * scale
  canvas.height = h * scale
  ctx.scale(scale, scale)
  return { ctx, w, h, style: getComputedStyle(canvas) }
}

export function phosphor(canvas: HTMLCanvasElement, open: boolean, closedAt: number) {
  const surface = glowSurface(canvas)
  if (!surface) return () => {}
  const { ctx, w, h, style } = surface
  ctx.translate(w / 2, h / 2)
  ctx.globalCompositeOperation = 'lighter'
  const white = style.getPropertyValue('--shine').trim()
  const warm = style.getPropertyValue('--hardware-ivory').trim()

  const layers = [
    { radius: 5, decay: 5, intensity: 1.1, color: white },
    { radius: 16, decay: 10, intensity: .54, color: warm },
    { radius: 64, decay: 17, intensity: .19, color: warm },
  ].map(layer => {
    const { radius, color } = layer
    const spot = glowBrush(48, color)
    const pitch = radius / 3
    const samples = Array.from({ length: Math.ceil(w / (2 * pitch)) }, (_, i) => {
      const x = i * pitch
      const last = 297 - 82 * Math.sqrt(2 * x / w)
      return { x, last }
    })
    return { ...layer, samples, spot }
  })

  let lit = false
  return (elapsed: number) => {
    const time = open ? elapsed : closedAt + crtMs - elapsed
    if (lit) ctx.clearRect(-w / 2, -h / 2, w, h)
    lit = time > 184 && time < crtMs
    if (!lit) return
    const ignition = Math.min(1, (time - 184) / 32)
    const focus = Math.exp(-Math.max(0, 298 - time) / 11 - Math.max(0, time - 298) / 49)
    const fade = Math.min(1, (crtMs - time) / 42)
    for (const { radius, samples, spot, decay, intensity } of layers) {
      for (const { x, last } of samples) {
        const age = Math.max(0, time - last)
        if (age > 6 * decay) break
        ctx.globalAlpha = ignition * intensity * Math.exp(-age / decay) / 3
        ctx.drawImage(spot, x - radius, -radius, radius * 2, radius * 2)
        if (x) ctx.drawImage(spot, -x - radius, -radius, radius * 2, radius * 2)
      }
      ctx.globalAlpha = focus * fade * Math.min(1, Math.sqrt(intensity))
      ctx.drawImage(spot, -radius, -radius, radius * 2, radius * 2)
    }
  }
}
