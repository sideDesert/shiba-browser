export const orbit = [...new Set(Array.from({ length: 240 }, (_, i) => {
  const angle = i / 240 * Math.PI * 2 - 1.1
  const x = 12 * Math.cos(angle)
  const y = 2.6 * Math.sin(angle)
  return 14 + Math.round(x + 0.4 * y) + 31 * (8 + Math.round(y - 0.4 * x))
}))].map(index => ({ x: index % 31, y: Math.floor(index / 31) }))

export function paintOrbit(context: CanvasRenderingContext2D, elapsed: number) {
  context.clearRect(0, 0, 31, 17)
  for (let i = 0; i < orbit.length; i++) {
    const age = elapsed - 600 - i * 4000 / orbit.length
    if (age < 0) break
    const fade = Math.min(1, Math.max(0, (age % 4000 - 80) / 360))
    const { x, y } = orbit[i]
    context.globalAlpha = 1 - .38 * fade
    context.beginPath()
    context.arc(x + .5, y + .5, (1.15 - .31 * fade) / 2, 0, 2 * Math.PI)
    context.fill()
  }
}

export function animateOrbit(context: CanvasRenderingContext2D) {
  const canvas = context.canvas
  context.setTransform(canvas.width / 31, 0, 0, canvas.height / 17, 0, 0)
  let frame = 0
  let visible = false
  let disposed = false
  let needsColor = true
  let elapsed = 0
  let start = 0
  function draw(now: number) {
    const time = elapsed + now - start
    if (time >= 600) {
      if (needsColor) {
        context.fillStyle = getComputedStyle(canvas).color
        needsColor = false
      }
      paintOrbit(context, time)
    }
    frame = requestAnimationFrame(draw)
  }
  function sync() {
    if (disposed) return
    const paused = document.hidden || !visible ||
      canvas.closest('[hidden], .aq-lobby[inert], .sv-workspace[inert], .service-console[data-open=true]:not([data-moving])')
    if (paused && frame) {
      cancelAnimationFrame(frame)
      frame = 0
      elapsed += performance.now() - start
    } else if (!paused && !frame) {
      start = performance.now()
      frame = requestAnimationFrame(draw)
    }
  }
  const view = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  })
  view.observe(canvas.closest('.aq-display') || canvas)
  const state = new MutationObserver(sync)
  for (let node = canvas.parentElement; node; node = node.parentElement) {
    state.observe(node, { attributeFilter: ['hidden', 'inert', 'data-open', 'data-moving'] })
  }
  document.addEventListener('visibilitychange', sync)
  return () => {
    disposed = true
    cancelAnimationFrame(frame)
    view.disconnect()
    state.disconnect()
    document.removeEventListener('visibilitychange', sync)
  }
}
