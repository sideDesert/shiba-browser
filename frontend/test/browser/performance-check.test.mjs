import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { signIn } from '../../scripts/preview.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'
import { checkTouchTarget } from './touch-target.mjs'

let origin, fixture
before(async () => { origin = await startSocialPreview(() => fixture) })
after(stopSocialPreview)

for (const touch of [false, true]) test('Performance check stays local on ' + (touch ? 'touch' : 'desktop'), async t => {
  fixture = { ...reset(), accepted: true }
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: touch, isMobile: touch, colorScheme: touch ? 'light' : 'dark',
  })
  const errors = []
  const chunks = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (request.resourceType() === 'script' && request.url().includes('performance-sample')) chunks.push(request)
  })
  await page.addInitScript(() => {
    window.copies = []
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copies.push(text) } } })
  })
  await signIn(page, origin)
  await page.goto(origin)
  const button = name => page.getByRole('button', { name, exact: true })
  const use = locator => touch ? locator.tap() : locator.click()
  await use(button('Settings'))
  await use(page.getByRole('tab', { name: 'System' }))
  await use(button('Performance'))
  const start = button('Start check')
  await start.waitFor()
  assert.equal(chunks.length, 0)
  assert.ok(await start.getAttribute('data-agent-confirm'))
  if (!touch) {
    await start.press('Escape')
    await button('Performance').waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Performance')
    await page.keyboard.press('Enter')
    await start.waitFor()
  }
  if (touch) {
    await page.setViewportSize({ width: 320, height: 568 })
    await checkTouchTarget(start)
    await checkTouchTarget(button('Back'))
  }
  await use(start)
  await button('Stop check').waitFor()
  assert.equal(chunks.length, 1)
  await use(button('Return to desktop'))
  await use(button('Settings'))
  await button('Stop check').or(button('Copy summary')).first().waitFor()
  if (await button('Stop check').isVisible()) await use(button('Stop check'))
  const copy = button('Copy summary')
  await copy.waitFor()
  assert.ok(await copy.getAttribute('data-agent-confirm'))
  assert.deepEqual(await page.evaluate(() => window.copies), [])
  const details = page.getByRole('region', { name: 'Performance details' })
  if (touch) {
    await checkTouchTarget(copy)
    await checkTouchTarget(button('Clear'))
    assert.ok(await details.evaluate(el => el.clientHeight > 12 && el.scrollWidth <= el.clientWidth + 1))
  }
  await details.press('End')
  await page.waitForFunction(() => {
    const region = document.querySelector('[aria-label="Performance details"]')
    return region.scrollHeight - region.scrollTop - region.clientHeight <= 1
  })
  await use(copy)
  await page.waitForFunction(() => window.copies.length === 1)
  const [summary] = await page.evaluate(() => window.copies)
  assert.ok(summary.startsWith('SAMPLE '))
  assert.ok(summary.includes('MAX FRAME GAP '))
  assert.ok(summary.includes('REQUESTS '))
  assert.ok([...summary].every(char => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .\/\n'.includes(char)))
  await use(button('Clear'))
  await start.waitFor()
  assert.equal(await copy.count(), 0)
  assert.deepEqual(errors, [])
})
