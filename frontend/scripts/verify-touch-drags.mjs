import assert from 'node:assert/strict'
import { verifyApplication } from './application-story.mjs'

await verifyApplication(async page => {
  await page.setViewportSize({ width: 390, height: 844 })
  const client = await page.context().newCDPSession(page)
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  const touch = (type, x, y) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: x === undefined ? [] : [{ x, y }],
  })

  const volume = page.getByRole('slider', { name: 'Volume' })
  const { x, y, travel, initial } = await volume.evaluate(input => {
    const rect = input.getBoundingClientRect()
    const thumb = parseFloat(getComputedStyle(input).getPropertyValue('--thumb-width'))
    const travel = rect.width - thumb
    const initial = input.valueAsNumber
    return { x: rect.x + thumb * .75 + travel * initial / 100, y: rect.y + rect.height / 2, travel, initial }
  })
  await touch('touchStart', x, y)
  assert.equal(Number(await volume.inputValue()), initial)
  for (const dx of [2, 24, 0]) {
    await touch('touchMove', x + dx, y)
    const expected = Math.round(initial + dx * 100 / travel)
    await page.waitForFunction(value => document.querySelector('input[aria-label="Volume"]').valueAsNumber === value, expected)
  }
  await touch('touchEnd')
  await volume.press('ArrowRight')
  assert.equal(Number(await volume.inputValue()), initial + 1)

  await page.locator('.aq-start button').first().click()
  const dock = page.getByLabel('Participants', { exact: true })
  await dock.waitFor()
  await dock.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  const before = await dock.boundingBox()
  const center = before.x + before.width / 2
  await touch('touchStart', center, before.y + 6)
  for (const dy of [2, 16, 48]) await touch('touchMove', center, before.y + 6 - dy)
  await touch('touchEnd')
  const after = await dock.boundingBox()
  assert.ok(Math.abs(before.y - after.y - 48) < 1, 'Dock should follow the grip')

  const videos = dock.getByLabel('Participant videos')
  const list = await videos.boundingBox()
  await touch('touchStart', center, list.y + list.height / 2)
  for (let dx = 5; dx <= 80; dx += 5) await touch('touchMove', center - dx, list.y + list.height / 2)
  await touch('touchEnd')
  assert.ok(await videos.evaluate(el => el.scrollLeft > 0))
  assert.deepEqual(await dock.boundingBox(), after)
  await page.setViewportSize({ width: 1280, height: 860 })
  await videos.locator('li:not(:first-child)').evaluateAll(tiles => tiles.forEach(tile => tile.remove()))
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const solo = await videos.boundingBox()
  const surface = await page.locator('[data-drag-surface]').boundingBox()
  const bottom = surface.y + surface.height
  const right = surface.x + surface.width
  await touch('touchStart', solo.x + solo.width / 2, solo.y + solo.height / 2)
  await touch('touchMove', right - 60, bottom - 60)
  await touch('touchMove', right - 10, bottom - 10)
  await touch('touchEnd')
  const corner = await dock.boundingBox()
  assert.ok(Math.abs(corner.y + corner.height - bottom) < 1, 'Solo video should reach the bottom')
  assert.ok(Math.abs(corner.x + corner.width - right) < 1, 'Solo video should reach the right edge')
  console.log('Volume, dock dragging, solo video dragging and participant scrolling passed')
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto(new URL('/iframe.html?viewMode=story&id=shiba-ii-radio--player', page.url()).href)
  const menu = await page.getByRole('button', { name: 'Station menu' }).boundingBox()
  const ring = page.locator('[data-ring]')
  const start = await ring.evaluate(el => el.style.transform)
  const mx = menu.x + menu.width / 2
  const my = menu.y + menu.height / 2
  await touch('touchStart', mx, my)
  await touch('touchMove', mx + 2, my)
  await page.waitForFunction(initial => document.querySelector('[data-ring]').style.transform !== initial, start)
  await touch('touchMove', mx + 20, my)
  await touch('touchEnd')
  const station = page.locator('button[aria-current=true]')
  assert.ok(await station.evaluate(el => !!el.closest('[inert]')), 'Dragging should not open the menu')
  await page.waitForFunction(initial => document.querySelector('[data-ring]').style.transform === initial, start)
  await touch('touchStart', mx, my)
  await touch('touchMove', mx + 2, my)
  await touch('touchEnd')
  assert.ok(await station.evaluate(el => !el.closest('[inert]')), 'Small tap drift should still open the menu')
  console.log('Radio first movement, snap and tap passed')
})
