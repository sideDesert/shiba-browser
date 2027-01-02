import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { conversation, signIn } from '../../scripts/preview.mjs'
import { match, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

test('decorative motion pauses behind Settings and in hidden pages, then resumes without losing the terminal draft', async t => {
  const fixture = { ...conversation(match), notifications: [] }
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const button = name => page.getByRole('button', { name, exact: true })
  const visibility = hidden => page.evaluate(hidden => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
    Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  const running = selector => page.locator(selector).evaluateAll(nodes => nodes.some(node =>
    node.getAnimations().some(animation => animation.playState === 'running' && animation.effect.getTiming().iterations === Infinity)))
  const check = async selector => {
    assert.ok(await running(selector), selector)
    await visibility(true)
    assert.equal(await running(selector), false, selector)
    await visibility(false)
    assert.ok(await running(selector), selector)
  }
  await page.addInitScript(() => {
    window.orbitDraws = 0
    const clear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.classList.contains('aq-orbit')) window.orbitDraws++
      return clear.apply(this, args)
    }
  })
  await page.clock.install()
  await signIn(page, origin)
  await page.goto(origin)
  await button('Wi-Fi').click()
  const signal = page.locator('.receiver-scope .receiver-lit')
  await signal.waitFor()
  await visibility(true)
  const paused = await signal.getAttribute('d')
  await page.clock.fastForward(500)
  assert.equal(await signal.getAttribute('d'), paused)
  await visibility(false)
  await page.waitForFunction(previous => document.querySelector('.receiver-scope .receiver-lit').getAttribute('d') !== previous, paused)
  await button('Wi-Fi').click()
  const closed = page.locator('.extended-glyph-screen[data-open=false][inert]')
  await closed.waitFor({ state: 'attached' })
  await closed.evaluate(screen => {
    const observer = new MutationObserver(() => {
      observer.disconnect()
      window.firstTrayHeight = screen.style.getPropertyValue('--tray-height')
      window.firstContentHeight = screen.querySelector('.extended-screen-tray').offsetHeight + 'px'
    })
    observer.observe(screen, { attributes: true, attributeFilter: ['data-open'] })
  })
  await button('Power').click()
  await button('Cancel').waitFor()
  assert.ok(await page.evaluate(() => window.firstTrayHeight && window.firstTrayHeight === window.firstContentHeight))
  await button('Cancel').click()
  await closed.waitFor({ state: 'attached' })
  await button('Lounge').click()
  const suspended = async () => {
    const before = await page.evaluate(() => window.orbitDraws)
    await page.clock.fastForward(500)
    assert.equal(await page.evaluate(() => window.orbitDraws), before)
    return before
  }
  await page.waitForFunction(() => window.orbitDraws > 1)
  await visibility(true)
  const before = await suspended()
  await visibility(false)
  await page.waitForFunction(count => window.orbitDraws > count, before)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('path.aq-orbit').waitFor({ state: 'attached' })
  await suspended()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.locator('canvas.aq-orbit').waitFor()
  await button('Lounge').click()
  await page.getByRole('textbox', { name: 'Message', exact: true }).waitFor({ state: 'hidden' })
  await suspended()
  await button('Sidedesert').click()
  const command = page.getByLabel('Terminal command', { exact: true })
  await command.fill('draft')
  await page.clock.fastForward(45_000)
  await command.dispatchEvent('pointermove')
  await page.clock.fastForward(20_000)
  assert.equal(await page.locator('.sd-night').count(), 0)
  await visibility(true)
  await page.clock.fastForward(45_000)
  assert.equal(await page.locator('.sd-night').count(), 0)
  await visibility(false)
  await page.locator('.sd-night pre').first().waitFor()
  await check('.sd-night > *')
  await button('Settings').click()
  await page.locator('.sv-back[aria-hidden=false] .rig-wheel:not([inert])').waitFor()
  assert.equal(await running('.sd-night > *'), false)
  await check('.cooler [data-spinning]')
  await button('Return to desktop').click()
  await page.locator('.hibari-console[data-open=false]:not([data-moving])').waitFor()
  assert.ok(await running('.sd-night > *'))
  assert.equal(await running('.cooler [data-spinning]'), false)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await running('.sd-night > *'), false)
  await page.locator('.sd-night').click()
  assert.equal(await command.inputValue(), 'draft')
})
