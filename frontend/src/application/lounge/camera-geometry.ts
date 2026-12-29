export type CameraEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
export type CameraSize = { width: number; height: number }
type Rect = CameraSize & { left: number; top: number }

function axis(start: number, size: number, extent: number, min: number, delta: number, leading: boolean, trailing: boolean) {
  const anchor = leading ? start + size : start
  const limit = leading ? anchor : extent - anchor
  const length = leading || trailing
    ? Math.min(limit, Math.max(Math.min(size, min), size + (leading ? -delta : delta)))
    : size
  const space = extent - length
  const offset = leading ? anchor - length : anchor
  const fraction = space > 0 ? Math.max(0, Math.min(1, offset / space)) : .5
  return { length, fraction }
}

export function resizeCamera(edge: CameraEdge, rect: Rect, area: Rect, minimum: CameraSize, dx: number, dy: number) {
  const horizontal = axis(rect.left - area.left, rect.width, area.width, minimum.width, dx, edge.includes('w'), edge.includes('e'))
  const vertical = axis(rect.top - area.top, rect.height, area.height, minimum.height, dy, edge.includes('n'), edge.includes('s'))
  return {
    size: { width: horizontal.length, height: vertical.length },
    position: { x: horizontal.fraction, y: vertical.fraction },
  }
}
