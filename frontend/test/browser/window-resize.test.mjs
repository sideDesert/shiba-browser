import assert from 'node:assert/strict'
import test from 'node:test'
import { devices, webkit } from 'playwright-core'
import { testPage } from './fixture.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'
import { checkTouchTarget } from './touch-target.mjs'

test('Lounge resizes by touch from the bottom right without stealing Send', async t => {
  const fixture = { ...reset(), accepted: true }
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  const page = await testPage(t, devices['Pixel 5'])
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  const button = name => page.getByRole('button', { name, exact: true })
  await page.goto(origin)
  await button('Lounge').tap()
  const input = page.getByRole('textbox', { name: 'Message' })
  await input.fill('Check the corner')
  await checkTouchTarget(button('Send'))
  await input.blur()
  const frame = page.locator('.aqua-window')
  const grip = button('Resize Lounge from bottom right')
  const before = await frame.boundingBox()
  const x = Math.round(before.x + before.width) - 36
  const y = Math.round(before.y + before.height) - 12
  const client = await page.context().newCDPSession(page)
  const touch = (type, x, y) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
  })
  await touch('touchStart', x, y)
  await touch('touchMove', x - 50, y - 64)
  await page.waitForFunction(width => Math.abs(document.querySelector('.aqua-window').offsetWidth - width) <= 1, before.width - 50)
  await touch('touchEnd')
  const after = await frame.boundingBox()
  assert.ok(Math.abs(after.height - before.height + 64) <= 1)
  assert.ok(Math.abs(after.width - before.width + 50) <= 1)
  await grip.press('Shift+ArrowRight')
  assert.equal((await frame.boundingBox()).width, after.width + 16)
})

async function checkDock(page) {
  const dock = await page.locator('.desktop-dock .dock-base').boundingBox()
  const footer = await page.locator('.desktop-dock').boundingBox()
  assert.ok(Math.abs(dock.x + dock.width / 2 - footer.x - footer.width / 2) <= 1, JSON.stringify({ dock, footer }))
  return dock
}

test('mobile Lounge leaves the dock centered through drag, restore and resize in WebKit', async t => {
  const fixture = { ...reset(), accepted: true }
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  const page = await testPage(t, {
    ...devices['iPhone 15'], viewport: { width: 402, height: 874 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
  }, webkit)
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Lounge', exact: true }).tap()
  const frame = page.locator('.aqua-window')
  const handle = frame.locator('.window-move')
  await page.getByRole('textbox', { name: 'Message' }).waitFor()
  const dock = await checkDock(page)
  const before = await frame.boundingBox()
  const bar = await handle.boundingBox()
  const x = bar.x + bar.width / 2
  const y = bar.y + bar.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 8, y - 11)
  await page.mouse.up()
  const positioned = () => page.locator('.aqua-window[data-positioned][data-zoom=false]').waitFor()
  await positioned()
  const moved = await frame.boundingBox()
  assert.ok(moved.x > before.x && moved.y < before.y)
  assert.deepEqual(await checkDock(page), dock)
  await handle.dblclick()
  await page.locator('.aqua-window[data-zoom=true]').waitFor()
  await handle.dblclick()
  await positioned()
  assert.deepEqual(await checkDock(page), dock)
  await page.getByRole('button', { name: 'Resize Lounge from bottom right' }).press('Shift+ArrowUp')
  await page.waitForFunction(height => document.querySelector('.aqua-window').offsetHeight < height, moved.height)
  assert.deepEqual(await checkDock(page), dock)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.waitForFunction(() => document.querySelector('.aqua-window').offsetWidth <= innerWidth)
  await checkDock(page)
})

test('Lounge dock clears the composer before the next hit test after a resize', async t => {
  const fixture = { ...reset(), accepted: true }
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  const page = await testPage(t, { viewport: { width: 1280, height: 800 } })
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin)
  await page.getByRole('button', { name: 'Lounge', exact: true }).click()
  const input = page.getByRole('textbox', { name: 'Message', exact: true })
  await input.waitFor()
  const grip = page.getByRole('button', { name: 'Resize Lounge from bottom right' })
  const rect = await grip.boundingBox()
  const x = rect.x + rect.width / 2
  const y = rect.y + rect.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 210, y - 110)
  await page.mouse.up()
  await page.locator('.aqua-window[data-positioned]').waitFor()
  const hits = await grip.evaluate(handle => {
    const frame = handle.parentElement
    const dock = document.querySelector('.desktop-dock .dock-base')
    const field = frame.querySelector('.aq-compose input[aria-label="Message"]')
    const height = frame.offsetHeight
    const width = frame.offsetWidth
    return [1, 0].map(step => {
      frame.style.width = width + step * 210 + 'px'
      frame.style.height = height + step * 110 + 'px'
      handle.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true }))
      const box = field.getBoundingClientRect()
      const monitor = frame.getBoundingClientRect()
      const base = dock.getBoundingClientRect()
      return {
        clear: base.top >= monitor.bottom,
        centered: Math.abs(base.left + base.width / 2 - innerWidth / 2) <= 1,
        editable: document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === field,
      }
    })
  })
  for (const hit of hits) assert.deepEqual(hit, { clear: true, centered: true, editable: true })
})
