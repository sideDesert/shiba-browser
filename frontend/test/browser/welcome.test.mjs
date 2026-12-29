import assert from 'node:assert/strict'
import { test } from 'node:test'
import { devices, webkit } from 'playwright-core'
import { testPage } from './fixture.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'
import { signIn } from '../../scripts/preview.mjs'

test('Handbook stays accessible to guests and members on /welcome', async t => {
  const fixture = { ...reset(), accepted: true }
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  for (const device of ['iPhone 15', 'iPad Pro 11 landscape']) {
    const page = await testPage(t, { ...devices[device], reducedMotion: 'reduce' }, webkit)
    page.setDefaultTimeout(12000)
    const button = name => page.getByRole('button', { name, exact: true })
    const open = async () => {
      await page.goto(origin + '/welcome', { waitUntil: 'domcontentloaded' })
      await button('Start tour').waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, device)
      await button('Lounge chapter').tap()
      await button('Open Lounge').tap()
    }
    await open()
    await button('Continue with Google').waitFor()
    await signIn(page, origin)
    await open()
    await button('Lounge profile').waitFor()
    if (device === 'iPhone 15') await button('Rooms').tap()
    await button('Log out').tap()
    await button('Continue with Google').waitFor()
    await page.close()
  }
})
