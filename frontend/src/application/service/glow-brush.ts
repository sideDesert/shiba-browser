export function glowBrush(radius: number, color: string, halo?: string) {
  const offscreen = typeof document === 'undefined'
  const spot = offscreen ? new OffscreenCanvas(radius * 2, radius * 2) : document.createElement('canvas')
  if (!offscreen) spot.width = spot.height = radius * 2
  const brush = spot.getContext('2d', { willReadFrequently: offscreen })!
  const glow = brush.createRadialGradient(radius, radius, 0, radius, radius, radius)
  glow.addColorStop(0, color)
  if (halo !== undefined) glow.addColorStop(.18, halo)
  glow.addColorStop(1, 'transparent')
  brush.fillStyle = glow
  brush.fillRect(0, 0, spot.width, spot.height)
  return spot
}
