import assert from 'node:assert/strict'
import { mkdtemp, mkdir } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { devices, webkit } from 'playwright-core'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

let browser, origin, fixture, output

before(async () => {
  await mkdir('../tmp', { recursive: true })
  output = await mkdtemp('../tmp/mobile-')
  console.log('Mobile evidence:', output)
  browser = await webkit.launch({ headless: !process.env.SHIBA_HEADED })
  origin = await startSocialPreview(() => fixture)
})

after(async () => {
  if (browser) await browser.close()
  await stopSocialPreview()
})

for (const name of ['iPhone 15', 'iPhone 15 landscape', 'iPad Pro 11', 'iPad Pro 11 landscape']) {
  test(name, async t => {
    fixture = { ...reset(), accepted: true }
    const device = devices[name]
    const page = await browser.newPage(device)
    const context = page.context()
    const prefix = output + '/' + name.replaceAll(' ', '-')
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(7000)
    t.after(() => context.close())
    await context.tracing.start({ screenshots: true, snapshots: true })
    const capture = async step => {
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: prefix + '-' + step + '.png', animations: 'disabled', scale: 'css' })
      const layout = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])
      assert.deepEqual(layout, [device.viewport.width, device.viewport.width], step)
    }
    const button = label => page.getByRole('button', { name: label, exact: true })
    const open = app => page.getByRole('navigation', { name: 'Desktop shortcuts' })
      .getByRole('button', { name: 'Open ' + app, exact: true }).tap()
    try {
      await context.addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
      await page.goto(origin)
      await button('Open Film club').waitFor()
      const roomSearch = page.getByRole('searchbox', { name: 'Find a room' })
      await roomSearch.tap()
      await roomSearch.fill('no-such-room')
      await button('Open Film club').waitFor({ state: 'hidden' })
      await roomSearch.clear()
      await button('Open Film club').waitFor()
      await capture('rooms')
      await page.evaluate(() => addEventListener('touchstart', event => { window.observedTouch = event.isTrusted }, { once: true }))
      await open('Friends')
      assert.equal(await page.evaluate(() => window.observedTouch), true)
      const search = page.getByRole('searchbox', { name: 'Find a friend' })
      await search.tap()
      await search.fill('Mika')
      const result = button('Send friend request to Mika #100007')
      await result.tap({ trial: true })
      await capture('friends')
      await open('Chat')
      const chat = page.getByRole('region', { name: 'Chat window' })
      await chat.getByRole('button', { name: 'Aya', exact: true }).tap()
      const box = chat.getByRole('textbox', { name: 'Message' })
      await box.tap()
      await box.fill('Movie tonight?')
      await capture('draft')
      await chat.getByRole('button', { name: 'Send message' }).tap()
      await chat.getByText('Movie tonight?', { exact: true }).first().waitFor()
      assert.deepEqual(fixture.messages.map(message => message.content), ['Movie tonight?'])
      assert.equal(await box.inputValue(), '')
      await capture('sent')
      assert.deepEqual(errors, [])
    } catch (error) {
      await page.screenshot({ path: prefix + '-failure.png', scale: 'css', timeout: 3000 }).catch(() => {})
      throw error
    } finally {
      await context.tracing.stop({ path: prefix + '.zip' })
    }
  })
}
