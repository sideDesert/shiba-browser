import test from 'node:test'
import assert from 'node:assert/strict'
import { resizeCamera } from '../src/application/lounge/camera-geometry.ts'

const area = { left: 12, top: 120, width: 402, height: 754 }
const rect = { left: 92, top: 300, width: 240, height: 144 }
const minimum = { width: 192, height: 88 }
function resize(edge, dx, dy) {
  const { size, position } = resizeCamera(edge, rect, area, minimum, dx, dy)
  assert.ok(position.x >= 0 && position.x <= 1 && position.y >= 0 && position.y <= 1)
  const left = area.left + position.x * (area.width - size.width)
  const top = area.top + position.y * (area.height - size.height)
  return [left, top, left + size.width, top + size.height]
}

test('camera edges move only the requested sides and keep the opposite sides fixed', () => {
  for (const edge of ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se']) {
    const x = edge.includes('w') ? -1 : 1
    const y = edge.includes('n') ? -1 : 1
    const expected = (left, top, right, bottom) => [
      edge.includes('w') ? left : 92, edge.includes('n') ? top : 300,
      edge.includes('e') ? right : 332, edge.includes('s') ? bottom : 444,
    ]
    assert.deepEqual(resize(edge, x * 11.5, y * 31), expected(80.5, 269, 343.5, 475), edge)
    assert.deepEqual(resize(edge, x * 999, y * 999), expected(12, 120, 414, 874), edge)
    assert.deepEqual(resize(edge, x * -999, y * -999), expected(140, 356, 284, 388), edge)
  }
})

test('a camera filling the surface can shrink from any corner without dividing by zero', () => {
  const full = resizeCamera('nw', area, area, minimum, -10, -20)
  assert.deepEqual(full.size, { width: 402, height: 754 })
  assert.ok(Number.isFinite(full.position.x) && Number.isFinite(full.position.y))
  for (const edge of ['ne', 'nw', 'se', 'sw']) {
    const west = edge.includes('w'), north = edge.includes('n')
    const next = resizeCamera(edge, area, area, minimum, west ? 32 : -32, north ? 10 : -10)
    assert.deepEqual(next.position, { x: west ? 1 : 0, y: north ? 1 : 0 })
    assert.deepEqual(next.size, { width: 370, height: 744 })
  }
})
