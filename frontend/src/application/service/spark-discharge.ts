import { glowBrush } from './glow-brush'

export type SparkOptions = {
  start: number
  liftMs: number
  w: number
  h: number
  scale: number
  hot: string
  amber: string
  ember: string
}

export function renderSparks(canvas: HTMLCanvasElement | OffscreenCanvas, options: SparkOptions, done: () => void) {
  const { start: startedAt, liftMs, w, h, scale, hot, amber, ember } = options
  const secondContact = liftMs * .54
  const pulls = [
    [0, .18, 225, 60, .53],
    [secondContact, .76, 178, 52, -.39],
  ]
  const sparksEnd = secondContact + 1200
  // Prefer software rasterization in the worker so WebKit's Settings repaint can't block spark draws.
  const ctx = canvas.getContext('2d', { willReadFrequently: typeof document === 'undefined' })
  if (!ctx) {
    if (typeof document === 'undefined') throw new Error('Spark canvas unavailable')
    done()
    return
  }
  canvas.width = w * scale
  canvas.height = h * scale
  ctx.scale(scale, scale)
  ctx.globalCompositeOperation = 'lighter'
  const size = Math.min(w, h)
  const inset = h * .019
  const floor = h + inset - h * .009
  ctx.translate(0, -inset)
  const bloom = glowBrush(32, hot, amber)
  ctx.lineCap = 'round'

  let seed = 829
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const filings = pulls.flatMap(([start, contact, duration, count, drift]) =>
    Array.from({ length: count }, () => {
      const mass = random() ** 2
      const offset = random() ** 1.4
      const vy = .16 + random() ** 2 * 1.16
      const flight = (Math.sqrt(vy * vy + 4 * 1.38 * 1.01) - vy) / (2 * 1.38)
      return {
        born: start + offset * duration,
        x: w * (contact + offset * drift * .09) + size * (random() - .5) * .008,
        vx: size * (drift + (random() - .5) * (.42 + random() * .92)),
        vy: h * vy, flight,
        width: (1 + mass * 1.92) * Math.max(.85, Math.min(1.5, size / 700)),
        exposure: .006 + random() * .013,
      }
    }))

  let frame = 0
  const draw = () => {
    const time = performance.timeOrigin + performance.now() - startedAt
    if (time >= sparksEnd) {
      canvas.width = 0
      done()
      return
    }
    frame = requestAnimationFrame(draw)
    if (time <= 0) return
    ctx.clearRect(0, inset, w, h)
    for (const [start, contact, duration, , drift] of pulls) {
      const fraction = (time - start) / duration
      if (fraction < 0 || fraction > 1) continue
      const x = w * (contact + fraction * drift * .09)
      const radius = size * .034
      const heat = ctx.createRadialGradient(x, 0, 0, x, 0, radius)
      heat.addColorStop(0, hot)
      heat.addColorStop(.16, amber)
      heat.addColorStop(1, 'transparent')
      ctx.fillStyle = heat
      ctx.globalAlpha = (1 - fraction ** 3) * .72
      ctx.fillRect(x - radius, 0, radius * 2, radius)
    }
    for (const { born, x, vx, vy, flight, width, exposure } of filings) {
      const t = (time - born) / 1000
      if (t < 0 || t >= flight + .18) continue
      if (t >= flight) {
        const landingX = x + vx * (1 - Math.exp(-4 * flight)) / 4
        const cooling = 1 - (t - flight) / .18
        const radius = width * (3 + cooling * 5)
        ctx.globalAlpha = cooling ** 2
        ctx.drawImage(bloom, landingX - radius, floor - radius / 2, radius * 2, radius)
        ctx.fillStyle = cooling > .8 ? hot : ember
        ctx.fillRect(landingX - width, floor - width / 2, 2 * width, width)
        continue
      }
      const tail = t < .025 ? 0 : t - exposure
      const headX = x + vx * (1 - Math.exp(-4 * t)) / 4
      const headY = vy * t + 1.38 * h * t ** 2
      const dx = headX - x - vx * (1 - Math.exp(-4 * tail)) / 4
      const dy = headY - vy * tail - 1.38 * h * tail ** 2
      const length = Math.hypot(dx, dy)
      if (!length) continue
      const energy = 1 - .45 * t / flight
      const radius = width * 3.3
      ctx.save()
      ctx.translate(headX, headY)
      ctx.rotate(Math.atan2(dy, dx))
      ctx.globalAlpha = energy * .33
      ctx.drawImage(bloom, -length - radius, -radius, length + 2 * radius, 2 * radius)
      ctx.globalAlpha = energy * .22
      ctx.drawImage(bloom, -radius, -radius, 2 * radius, 2 * radius)
      const trail = ctx.createLinearGradient(-length, 0, 0, 0)
      trail.addColorStop(0, 'transparent')
      trail.addColorStop(.28, ember)
      trail.addColorStop(.7, amber)
      trail.addColorStop(1, energy > .7 ? hot : amber)
      ctx.globalAlpha = Math.sqrt(energy)
      ctx.strokeStyle = trail
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(-length, 0)
      ctx.lineTo(0, 0)
      ctx.stroke()
      ctx.globalAlpha = energy ** 2
      ctx.beginPath()
      ctx.moveTo(-length * .55, 0)
      ctx.lineTo(0, 0)
      ctx.lineWidth = width * .8
      ctx.strokeStyle = hot
      ctx.stroke()
      ctx.restore()
    }
  }
  frame = requestAnimationFrame(draw)
  return () => cancelAnimationFrame(frame)
}
