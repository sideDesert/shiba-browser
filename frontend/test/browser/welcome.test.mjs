import assert from 'node:assert/strict'
import { test } from 'node:test'
import { preview } from 'vite'
import { webkit, devices } from 'playwright-core'

test('the landing page links to the demo, privacy and sign-in', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  t.after(() => server.close())
  const browser = await webkit.launch()
  t.after(() => browser.close())
  for (const device of ['iPhone 15', 'iPad Pro 11 landscape']) {
    const page = await browser.newPage(devices[device])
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
