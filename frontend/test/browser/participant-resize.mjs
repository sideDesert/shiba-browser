import assert from 'node:assert/strict'
import { pinchPanel } from './participant-videos.mjs'
import { checkTouchTarget } from './touch-target.mjs'

async function measure(panel, previous) {
  if (previous) await panel.page().waitForFunction(({ width, height }) => {
    const rect = document.querySelector('.camera-dock > .dock-base').getBoundingClientRect()
    return rect.width !== width || rect.height !== height
  }, previous, { timeout: 4000 })
  return panel.evaluate(async element => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const { top, right, bottom, left, width, height } = element.getBoundingClientRect()
    const video = element.querySelector('video').getBoundingClientRect()
    return { top, right, bottom, left, width, height, feed: video.width, ratio: video.width / video.height }
  })
}

function pointer(page, cdp) {
  if (cdp) {
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    return {
      down: (x, y) => touch('touchStart', { x, y }),
      move: (x, y) => touch('touchMove', { x, y }),
      up: () => touch('touchEnd'),
    }
  }
  return {
    async down(x, y) {
      await page.mouse.move(x, y)
      await page.mouse.down()
    },
    move: (x, y) => page.mouse.move(x, y),
    up: () => page.mouse.up(),
  }
}

const sides = { n: 'top', e: 'right', s: 'bottom', w: 'left' }

function checkEdges(before, after, edge, dx, dy) {
  for (const [key, side] of Object.entries(sides)) {
    const delta = edge.includes(key) ? (key === 'n' || key === 's' ? dy : dx) : 0
    assert.ok(Math.abs(after[side] - before[side] - delta) <= 1.25, JSON.stringify({ edge, side, delta, before, after }))
  }
}

async function center(page, panel, mobile) {
  const before = await measure(panel)
  const label = await panel.locator('li > span').first().boundingBox()
  const x = label.x + label.width / 2
  const y = label.y + label.height / 2
  const { width, height } = page.viewportSize()
  const dx = width / 2 - (before.left + before.width / 2)
  const dy = mobile ? -150 : height / 2 - (before.top + before.height / 2)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
  const after = await measure(panel)
  assert.ok(Math.abs(after.left - before.left - dx) < 2 && Math.abs(after.top - before.top - dy) < 2, JSON.stringify({ before, after }))
  assert.ok(Math.abs(after.width - before.width) < 1 && Math.abs(after.height - before.height) < 1)
}

export async function checkPanelEdges(page, panel, cdp) {
  const { width, height } = page.viewportSize()
  const mobile = width < 600
  const input = pointer(page, cdp)
  assert.equal(await page.getByRole('button', { name: 'Resize participant videos' }).count(), 0)
  if (!cdp) await center(page, panel, mobile)
  const commands = await page.evaluate(() => [inputs.length, leaves])
  for (const edge of mobile ? ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] : ['w', 'nw', 'n', 'ne', 'e', 'se', 's', 'sw']) {
    const before = await measure(panel)
    const hx = Number(edge.includes('e')) - Number(edge.includes('w'))
    const hy = Number(edge.includes('s')) - Number(edge.includes('n'))
    const inset = edge.length === 1 ? 3 : 8
    const x = before.left + before.width / 2 + hx * (before.width / 2 - inset)
    const y = before.top + before.height / 2 + hy * (before.height / 2 - inset)
    const dx = hx * (mobile ? -16 : 30)
    const dy = hy * (mobile ? 20 : -18)
    await input.down(x, y)
    await input.move(x + dx / 2, y + dy / 2)
    const middle = await measure(panel, before)
    checkEdges(before, middle, edge, dx / 2, dy / 2)
    await input.move(x + dx, y + dy)
    await input.up()
    const after = await measure(panel, middle)
    checkEdges(before, after, edge, dx, dy)
    assert.ok(after.left >= -1 && after.top >= -1 && after.right <= width + 1 && after.bottom <= height + 1)
    if (edge === (mobile ? 'n' : 'w')) {
      assert.ok(after.feed > before.feed + 5, JSON.stringify({ edge, before, after }))
      assert.ok(Math.abs(after.ratio - before.ratio) < .015)
    }
  }
  if (process.env.SHIBA_CAPTURE_DIR) {
    const name = cdp ? 'touch' : mobile ? 'webkit' : 'desktop'
    await page.screenshot({ path: process.env.SHIBA_CAPTURE_DIR + '/participants-edges-' + name + '.png' })
  }
  const area = await panel.evaluate(element => element.closest('[data-drag-surface]').getBoundingClientRect().toJSON())
  const resized = await measure(panel)
  await input.down(resized.left + 8, resized.top + 8)
  await input.move(1, 1)
  await input.up()
  const anchored = await measure(panel, resized)
  checkEdges(resized, anchored, 'nw', area.left - resized.left, area.top - resized.top)
  const corner = cdp ? 8 : 16
  await input.down(anchored.right - corner, anchored.bottom - corner)
  await input.move(width - corner + 2, height - corner + 2)
  await measure(panel, anchored)
  await input.up()
  const large = await measure(panel, anchored)
  checkEdges(anchored, large, 'se', area.right - anchored.right, area.bottom - anchored.bottom)
  await input.down(large.right - 8, large.bottom - 8)
  await input.move(large.left + 20, large.top + 20)
  await input.up()
  const small = await measure(panel, large)
  assert.ok(Math.abs(small.left - large.left) <= 1)
  assert.ok(small.top >= large.top && small.top <= large.top + (mobile ? 12 : 1))
  assert.ok(small.width <= 112 && small.height <= 58 && small.feed > 0 && small.feed <= 64,
    JSON.stringify({ large, small }))
  if (mobile) await checkTouchTarget(page.getByRole('button', { name: 'Show call controls' }))
  if (cdp) {
    await pinchPanel(page, cdp, panel, [18, 23, 27])
    const zoom = await measure(panel)
    assert.ok(zoom.width > small.width + 10 && zoom.height > small.height + 10, JSON.stringify({ small, zoom }))
    assert.ok(zoom.feed > small.feed + 5 && Math.abs(zoom.ratio - small.ratio) < .015)
  } else if (!mobile) {
    await panel.locator('[data-edge=e]').press('Shift+ArrowRight')
    checkEdges(small, await measure(panel), 'e', 16, 0)
  }
  assert.deepEqual(await page.evaluate(() => [inputs.length, leaves]), commands)
}

export async function checkDockBounds(page, dock) {
  const gap = side => dock.evaluate((el, side) => {
    const surface = el.closest('[data-drag-surface]') ?? el.parentElement.parentElement
    return Math.abs(surface.getBoundingClientRect()[side] - el.getBoundingClientRect()[side])
  }, side)
  for (const side of ['left', 'right']) {
    const box = await dock.boundingBox()
    await page.mouse.move(box.x + 38, box.y + 32)
    await page.mouse.down()
    await page.mouse.move(side === 'left' ? 0 : 1279, 450, { steps: 5 })
    await page.mouse.up()
    const distance = await gap(side)
    assert.ok(distance < 1, `${side} edge gap was ${distance}px`)
  }
  await page.setViewportSize({ width: 1024, height: 900 })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.ok(await gap('right') < 1)
}
