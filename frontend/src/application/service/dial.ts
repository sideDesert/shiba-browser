const step = 32
const limit = 48
export const dialAngle = (index: number) => index * step - limit

type Point = { clientX: number; clientY: number }

export function startDial(bounds: DOMRect, down: Point, index: number) {
  const cx = bounds.left + bounds.width / 2
  const cy = bounds.top + bounds.height / 2
  const deadZone = Math.min(bounds.width, bounds.height) / 8
  let angle = dialAngle(index)
  let last: number | undefined
  let originX = 0, originY = 0, firstX = 0, firstY = 0
  let turning = false
  let tap = true

  function move(point: Point) {
    if (Math.hypot(point.clientX - down.clientX, point.clientY - down.clientY) >= 4) tap = false
    const x = point.clientX - cx
    const y = point.clientY - cy
    if (Math.hypot(x, y) < deadZone) {
      last = undefined
      return angle
    }
    const next = Math.atan2(y, x)
    if (last === undefined) {
      last = next
      originX = x
      originY = y
      firstX = firstY = 0
      return angle
    }
    if (!turning) {
      const dx = x - originX
      const dy = y - originY
      const distance = Math.hypot(dx, dy)
      if (distance < 4) return angle
      if (!firstX && !firstY) {
        firstX = dx
        firstY = dy
        return angle
      }
      const bend = (firstX * dy - firstY * dx) / distance
      const cross = originX * dy - originY * dx
      const radius = Math.hypot(originX, originY)
      if (Math.abs(cross) < 0.6 * distance * radius || bend * Math.sign(cross) < Math.min(1, radius * 0.007)) return angle
      turning = true
    }
    const delta = ((next - last) * 180 / Math.PI + 540) % 360 - 180
    last = next
    angle = Math.max(-limit, Math.min(limit, angle + delta))
    return angle
  }

  move(down)
  return {
    move,
    finish(up: Point) {
      const final = move(up)
      return tap ? (index + 1) % 4 : Math.round((final + limit) / step)
    },
  }
}
