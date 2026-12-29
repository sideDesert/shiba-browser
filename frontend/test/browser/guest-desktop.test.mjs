import assert from 'node:assert/strict'
import test from 'node:test'
import { devices, webkit } from 'playwright-core'
import { testPage } from './fixture.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'
import { signIn } from '../../scripts/preview.mjs'

test('Handbook reopens on a phone after Lounge preloads', async t => {
  const origin = await startSocialPreview(reset)
  t.after(stopSocialPreview)
  const page = await testPage(t, devices['iPhone 15'], webkit)
  page.setDefaultTimeout(6000)
  const button = name => page.getByRole('button', { name, exact: true })
  await page.goto(origin + '/welcome')
  await button('Close Handbook').tap()
  await page.locator('.aqua-window').waitFor({ state: 'attached' })
  await button('Handbook').tap()
  await button('Start tour').waitFor()
})

test('Handbook opens a guest Lounge and signing out returns to the guest desktop', async t => {
  const fixture = { ...reset(), accepted: true, profile: { email: 'fixture@example.com' } }
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  const page = await testPage(t, { viewport: { width: 1100, height: 820 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const requests = []
  page.on('request', request => {
    if (request.url().startsWith(origin + '/api/')) requests.push(request.url())
  })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await button('Start tour').waitFor()
  await page.locator('.sv-front:not([inert])').waitFor()
  for (const app of ['Radio', 'Settings', 'SideDesert', 'Lounge']) {
    await button(app + ' chapter').click()
    await page.waitForFunction(() => document.querySelector('video').currentTime > 0)
  }
  await button('Open Lounge').click()
  await button('Continue with Google').waitFor()
  assert.deepEqual(requests, [])
  assert.equal(await page.locator('form[action="/auth/google"] input[name="next"]').inputValue(), '/?app=lounge')
  await signIn(page, origin)
  await page.goto(origin + '/?app=lounge', { waitUntil: 'domcontentloaded' })
  await page.getByRole('textbox', { name: 'Message' }).waitFor()
  await button('Lounge profile').click()
  const account = page.getByRole('group', { name: 'Lounge account' })
  await account.getByText('fixture@example.com').waitFor()
  await account.getByText('Rowan', { exact: true }).waitFor()
  assert.equal(await account.locator('.glyph-marquee').count(), 0)
  assert.ok(await account.evaluate(panel => panel.scrollWidth <= panel.clientWidth))
  await account.getByRole('button', { name: 'Log out' }).click()
  await button('Continue with Google').waitFor()
  assert.equal(await page.locator('.aq-chat').count(), 0)
  await button('Close Lounge').click()
  await button('Handbook').click()
  await button('Start tour').waitFor()
  assert.deepEqual(errors, [])
})
