import assert from 'node:assert/strict'
import test from 'node:test'
import { devices } from 'playwright-core'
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
