import assert from 'node:assert/strict'
import { checkTouchTarget } from './touch-target.mjs'

const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
const capture = async (page, name) => {
  if (process.env.SHIBA_CAPTURE_DIR) await page.screenshot({ path: process.env.SHIBA_CAPTURE_DIR + '/participants-' + name + '.png' })
}

export async function checkFeeds(page) {
  const tile = index => page.locator('.camera-dock li').nth(index)
  async function decode(index, width, height) {
    await tile(index).locator('video').evaluate((video, [width, height]) => {
      Object.defineProperties(video, {
        videoWidth: { configurable: true, value: width },
        videoHeight: { configurable: true, value: height },
      })
      video.dispatchEvent(new Event('resize'))
    }, [width, height])
  }
  async function ratio(index, expected) {
    const video = await tile(index).locator('video').boundingBox()
    assert.ok(video && Math.abs(video.width / video.height - expected) < .015, JSON.stringify({ index, video, expected }))
  }
  await decode(0, 540, 960)
  await decode(1, 640, 480)
  await settle(page)
  await ratio(0, 9 / 16)
  await ratio(1, 4 / 3)
  await ratio(2, 16 / 9)
  await capture(page, 'mixed')
  await decode(0, 960, 540)
  await decode(1, 540, 960)
  await settle(page)
  await ratio(0, 16 / 9)
  await ratio(1, 9 / 16)
  await page.evaluate(() => window.setMayaCamera(false))
  await tile(1).locator('video').waitFor({ state: 'detached' })
  const muted = await tile(1).boundingBox()
  assert.ok(muted.width > 0 && muted.height > 0)
  await page.evaluate(() => window.setMayaCamera(true))
  await tile(1).locator('video').waitFor()
  await settle(page)
  await ratio(1, 16 / 9)
}

export async function checkCameraToggle(page, keyboard, panel) {
  const button = name => page.getByRole('button', { name, exact: true })
  const show = button('Show participant videos')
  const hide = button('Hide participant videos')
  const videos = panel.locator('video')
  const events = await page.evaluate(() => inputs.length)
  await checkTouchTarget(show)
  const box = await show.boundingBox()
  assert.ok(box.y >= 0 && box.y + box.height <= 416)
  assert.equal(await videos.first().isVisible(), false)
  const shell = await panel.boundingBox()
  assert.ok(shell.width <= box.width + 32 && shell.height <= box.height + 32, JSON.stringify({ shell, box }))
  await capture(page, 'keyboard')
  await show.tap()
  await checkTouchTarget(hide)
  await videos.first().waitFor()
  const video = await videos.first().boundingBox()
  assert.ok(video.width >= 96 && video.height >= 54 && video.y + video.height <= 416, JSON.stringify(video))
  await hide.tap()
  await show.waitFor()
  assert.ok(await keyboard.evaluate(el => document.activeElement === el))
  assert.equal(await page.evaluate(() => inputs.length), events)
}

export async function checkResizedKeyboard(page, panel) {
  const before = await panel.boundingBox()
  const keyboard = page.getByLabel('Shared browser keyboard')
  const resize = height => page.evaluate(value => {
    if (value) Object.defineProperty(visualViewport, 'height', { configurable: true, value })
    else delete visualViewport.height
    visualViewport.dispatchEvent(new Event('resize'))
  }, height)
  await page.getByRole('button', { name: 'Show keyboard' }).tap()
  await resize(415)
  await checkCameraToggle(page, keyboard, panel)
  await keyboard.blur()
  await resize(0)
  await settle(page)
  assert.deepEqual(await panel.boundingBox(), before)
}

export async function checkPanelDrag(page, cdp, panel, tile) {
  const label = await tile.locator(':scope > span').boundingBox()
  const before = await panel.boundingBox()
  const x = label.x + label.width / 2
  const y = label.y + label.height / 2
  assert.ok(await tile.locator(':scope > span').evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), { x, y }))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 140 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await settle(page)
  const moved = await panel.boundingBox()
  assert.ok(moved.y < before.y - 100 && moved.y >= 0, JSON.stringify({ before, moved }))
  await checkTouchTarget(page.getByRole('button', { name: 'Show call controls' }))
  await capture(page, 'drag')
  await page.getByRole('button', { name: 'Unpin You' }).tap()
  const box = await tile.boundingBox()
  for (const [i, offset] of [0, 16, 32, 52].entries()) {
    await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart',
      touchPoints: [{ x: box.x + box.width * .24 - offset, y: box.y + box.height * .4 }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForFunction(() => document.querySelector('.camera-dock ul').scrollLeft > 5)
  assert.deepEqual(await panel.boundingBox(), moved)
}

export async function pinchPanel(page, cdp, target, gaps) {
  const box = await target.boundingBox()
  for (const [i, gap] of gaps.entries()) {
    await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart',
      touchPoints: [-1, 1].map((side, id) => ({
        x: box.x + box.width * .42 + side * gap, y: box.y + box.height * .67, id,
      })) })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await settle(page)
}

export async function checkCallTooltips(page, dock) {
  const tooltip = page.getByRole('tooltip')
  const controls = dock.locator('.camera-controls button')
  assert.deepEqual(await controls.evaluateAll(buttons =>
    buttons.map(button => button.ariaLabel).slice(0, 2)), ['Mute mic', 'Turn camera on'])
  await controls.nth(1).press('Shift+Tab')
  assert.equal(await tooltip.textContent(), 'Mute mic')
  await page.keyboard.press('Escape')
  await tooltip.waitFor({ state: 'hidden' })
  for (const control of await controls.all()) {
    await control.hover()
    assert.equal(await tooltip.textContent(), await control.getAttribute('aria-label'))
  }
  await page.mouse.move(0, 0)
}

export async function checkCameraEdges(page, dock) {
  async function shrink(side) {
    const initial = await dock.boundingBox()
    const handle = await dock.locator('[data-edge="' + side + '"]').boundingBox()
    const x = handle.x + handle.width / 2
    const y = handle.y + handle.height / 2
    const dx = side.includes('w') ? 1 : side.includes('e') ? -1 : 0
    const dy = side.includes('n') ? 1 : side.includes('s') ? -1 : 0
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx * 45, y + dy * 45, { steps: 5 })
    await settle(page)
    const box = await dock.boundingBox()
    const details = JSON.stringify({ side, initial, box })
    if (dy) assert.ok(box.height < initial.height - 40, details)
    if (dx) assert.ok(box.width < initial.width - 15, details)
    if (dx) assert.ok(Math.abs(box.x - initial.x + (dx > 0 ? box.width - initial.width : 0)) < 2, details)
    if (dy) assert.ok(Math.abs(box.y - initial.y + (dy > 0 ? box.height - initial.height : 0)) < 2, details)
    await page.mouse.move(x, y, { steps: 4 })
    await page.mouse.up()
    await settle(page)
  }
  await shrink('n')
  await page.evaluate(() => window.changeCall({ cameras: [{ id: 'local', name: 'You' }] }))
  await dock.locator('.camera-tile:only-child').waitFor()
  for (const side of ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se']) await shrink(side)
}

export async function checkFullscreenEdges(page) {
  const tile = page.locator('.aq-unit .camera-tile')
  await tile.getByLabel('You camera').waitFor()
  await tile.dblclick()
  await settle(page)
  for (const side of ['nw', 'se', 'n', 's', 'w', 'e', 'ne', 'sw']) {
    const start = await tile.boundingBox()
    const dx = side.includes('w') ? 1 : side.includes('e') ? -1 : 0
    const dy = side.includes('n') ? 1 : side.includes('s') ? -1 : 0
    const x = start.x + start.width / 2 - dx * (start.width / 2 - (dy ? 9 : 3))
    const y = start.y + start.height / 2 - dy * (start.height / 2 - (dx ? 9 : 3))
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx * 64, y + dy * 40, { steps: 5 })
    await settle(page)
    const box = await tile.boundingBox()
    const details = JSON.stringify({ side, start, box })
    assert.ok(Math.abs(start.width - box.width - 64) < 2, details)
    assert.ok(Math.abs(box.x - start.x - (1 + dx) * 32) < 2, details)
    assert.ok(Math.abs(box.y - start.y - (1 + dy) * 20) < 2, details)
    if (side === 'w') {
      await page.mouse.move(x + start.width, y)
      await settle(page)
      const minimum = await tile.boundingBox()
      assert.ok(minimum.width >= 96 && minimum.width < start.width / 4, JSON.stringify(minimum))
    }
    await page.mouse.move(x, y, { steps: 5 })
    await page.mouse.up()
    await settle(page)
    assert.ok(Math.abs((await tile.boundingBox()).width - start.width) < 2)
  }
}
