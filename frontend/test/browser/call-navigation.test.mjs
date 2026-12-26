import test from 'node:test'
import { navigateCall, openCallNavigation } from './call-navigation.mjs'

test('messaging a friend keeps the same call, settings and mic until explicit leave', async t => {
  const page = await openCallNavigation(t)
  page.setDefaultTimeout(12000)
  const viewport = page.viewportSize()
  await navigateCall(page, 'Still here', async phase => {
    if (phase !== 'chat') return
    await page.setViewportSize({ width: 730, height: 520 })
    await page.locator('.aq-bubble').filter({ hasText: 'Still here' }).waitFor()
    await page.setViewportSize(viewport)
  })
})
