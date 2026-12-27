import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meterScale } from '../src/application/service/meter-scale.ts'

test('voltmeter preserves all 41 radial ticks and the final six red ticks', () => {
  const { scale, redline } = meterScale()
  const normal = scale.split('M').slice(1)
  const red = redline.split('M').slice(1)
  assert.equal(normal.length, 35)
  assert.equal(red.length, 6)
  for (const [i, path] of [...normal, ...red].entries()) {
    const [x, y, dx, dy] = path.replace('l', ' ').split(' ').map(Number)
    assert.ok(Math.abs(Math.hypot(x - 120, y - 161) - 138) < 1e-8)
    assert.ok(Math.abs(Math.atan2(x - 120, 161 - y) * 180 / Math.PI - (i * 2.25 - 45)) < 1e-8)
    assert.ok(Math.abs(Math.hypot(dx, dy) - (i % 5 === 0 ? 9 : 4)) < 1e-8)
    assert.ok(Math.abs((x - 120) * dy - (y - 161) * dx) < 1e-8)
    assert.ok(Math.hypot(x + dx - 120, y + dy - 161) > 138)
  }
})
