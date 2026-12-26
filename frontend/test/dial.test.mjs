import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dialAngle, startDial } from '../src/application/service/dial.ts'

const box = { left: 150, top: 500, width: 100, height: 100 }
const point = (x, y) => ({ clientX: x + 200, clientY: y + 550 })
function rim(degrees) {
  const radians = degrees * Math.PI / 180
  return point(41 * Math.cos(radians), 41 * Math.sin(radians))
}

function turn(index, start, degrees) {
  const drag = startDial(box, rim(start), index)
  for (let i = 1; i < 12; i++) drag.move(rim(start + degrees * i / 12))
  return drag.finish(rim(start + degrees))
}

test('the four dial stops are 32 degrees apart', () => {
  assert.deepEqual([0, 1, 2, 3].map(dialAngle), [-48, -16, 16, 48])
})

test('turns in either direction work from any point on the rim, including across ±180°', () => {
  for (let start = -180; start <= 180; start += 10) {
    assert.equal(turn(1, start, 32), 2)
    assert.equal(turn(2, start, -32), 1)
  }
})

test('release snaps to the nearest stop and clamps at both ends', () => {
  for (const [degrees, index] of [[15, 0], [18, 1], [47, 1], [50, 2], [81, 3], [140, 3], [-90, 0]]) {
    assert.equal(turn(0, 0, degrees), index)
  }
})

test('clicks and taps advance one stop with wraparound and tolerate small pointer drift', () => {
  for (const index of [0, 1, 2, 3]) {
    assert.equal(startDial(box, rim(0), index).finish(rim(0)), (index + 1) % 4)
    assert.equal(startDial(box, point(0, 0), index).finish(point(2, 2)), (index + 1) % 4)
  }
  const swipe = startDial(box, point(0, 0), 2)
  swipe.move(point(20, 0))
  assert.equal(swipe.finish(point(0, 0)), 2)
})

test('straight swipes leave the dial still even along the edge', () => {
  for (let offset = -45; offset <= 45; offset += 5) {
    for (const [dx, dy] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const drag = startDial(box, point(offset, 0), 1)
      for (let i = 1; i < 90; i++) assert.equal(drag.move(point(offset + i * dx, i * dy)), -16)
      assert.equal(drag.finish(point(offset + 90 * dx, 90 * dy)), 1)
    }
  }
})

test('moving across the axle does not flip the dial', () => {
  const drag = startDial(box, rim(0), 1)
  drag.move(rim(10))
  drag.move(rim(32))
  const angle = drag.move(point(0, 0))
  assert.equal(drag.move(rim(180)), angle)
})
