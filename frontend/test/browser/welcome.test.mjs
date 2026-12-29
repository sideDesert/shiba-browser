import { mutedPage } from '../../scripts/muted-page.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { preview } from 'vite'
import { chromium, webkit, devices } from 'playwright-core'

test('the landing page links to the demo, privacy and sign-in', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  t.after(() => server.close())
  const browser = await webkit.launch()
  t.after(() => browser.close())
  for (const device of ['iPhone 15', 'iPad Pro 11 landscape']) {
    const page = await mutedPage(browser, devices[device])
    page.setDefaultTimeout(8000)
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/welcome')
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, device)
    const link = name => page.getByRole('link', { name, exact: true }).first().tap()
    await link('Watch demo')
    await page.waitForURL('**/welcome#tour')
    await page.getByRole('figure', { name: 'Screening demo' }).waitFor()
    await link('Privacy')
    await page.waitForURL('**/welcome#privacy')
    await link('Open Shiba')
    await page.waitForURL('**/login')
    const footer = page.locator('.login-panel footer')
    await footer.getByRole('button', { name: 'Continue with Google' }).waitFor()
    assert.equal(await footer.locator('a, button').count(), 1)
    await page.close()
  }
})

test('the welcome demo waits for meaningful visibility and respects pause and reduced motion', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await mutedPage(browser, { viewport: { width: 1280, height: 700 } })
  let requests = 0
  page.on('request', request => { if (request.resourceType() === 'media') requests++ })
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/welcome')
  const video = page.locator('video')
  const button = name => page.getByRole('button', { name, exact: true })
  const move = fraction => video.evaluate(async (element, fraction) => {
    await document.fonts.ready
    const stage = element.parentElement.getBoundingClientRect()
    window.scrollBy({ top: stage.top - innerHeight + stage.height * fraction, behavior: 'instant' })
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }, fraction)
  await move(.15)
  assert.equal(requests, 0)
  await move(1)
  await button('Pause demo').waitFor()
  await move(.1)
  await button('Play demo').waitFor()
  await move(1)
  await button('Pause demo').click()
  await button('Play demo').waitFor()
  await move(0)
  await move(1)
  assert.ok(await video.evaluate(element => element.paused))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await move(1)
  assert.ok(await video.evaluate(element => element.paused))
  await button('Play demo').click()
  await button('Pause demo').waitFor()
})
