import { chromium } from 'playwright-core'
const origin = process.env.STORYBOOK_URL ?? 'http://127.0.0.1:6006'

export async function verifyApplication(check, init) {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    if (init) await page.addInitScript(init)
    else page.setDefaultTimeout(5000)
    await openApplication(page)
    await check(page)
  } finally {
    await browser.close()
  }
}

async function openApplication(page) {
  await page.goto(origin + '/iframe.html?viewMode=story&id=shiba-ii-application--application')
  await page.locator('.aq-body').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}
