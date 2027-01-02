import assert from 'node:assert/strict'
import test from 'node:test'
import { devices, webkit } from 'playwright-core'
import { testPage } from './fixture.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'
import { signIn } from '../../scripts/preview.mjs'
import { ratio, pixels, background, foreground } from '../../scripts/contrast.mjs'

test('guest Lounge keeps the Privacy link readable and opens the policy in a new tab', async t => {
  const origin = await startSocialPreview(reset)
  t.after(stopSocialPreview)
  const page = await testPage(t, devices['Pixel 5'])
  page.context().setDefaultTimeout(12000)
  await page.goto(origin + '/?app=lounge')
  const privacy = page.getByRole('link', { name: 'Privacy', exact: true })
  await privacy.waitFor()
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme })
    const mark = page.getByRole('button', { name: 'Resize Lounge from bottom right' }).locator('svg')
    assert.ok(ratio(await foreground(mark), background(await pixels(mark))) >= 3, colorScheme + ' resize grip')
    const surface = background(await pixels(privacy))
    assert.ok(ratio(await foreground(privacy), surface) >= 4.5, colorScheme + ' Privacy text')
    assert.equal(await privacy.evaluate(link => getComputedStyle(link).textDecorationLine), 'underline')
    assert.ok(ratio(await foreground(privacy, 'textDecorationColor'), surface) >= 3, colorScheme + ' Privacy underline')
    await page.getByRole('button', { name: 'Continue with Google' }).press('Shift+Tab')
    assert.ok(await privacy.evaluate(link => link.matches(':focus-visible') && parseFloat(getComputedStyle(link).outlineWidth) > 0))
    assert.ok(ratio(await foreground(privacy, 'outlineColor'), surface) >= 3, colorScheme + ' Privacy focus')
  }
  const [policy] = await Promise.all([page.context().waitForEvent('page'), privacy.tap()])
  await policy.getByRole('heading', { name: 'Before you share the link' }).waitFor()
  assert.equal(policy.url(), origin + '/privacy')
  assert.equal(page.url(), origin + '/?app=lounge')
})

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
