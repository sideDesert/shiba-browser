import assert from 'node:assert/strict'
import { verifyApplication } from './application-story.mjs'

await verifyApplication(async page => {
  assert.equal(await page.evaluate(() => window.sounds), 0)
  const bell = page.getByRole('button', { name: 'Notifications' })
  const wifi = page.getByRole('button', { name: 'Wi-Fi' })
  async function check(active) {
    assert.equal(await page.locator('.extended-glyph-screen[data-open="true"]').count(), active ? 1 : 0)
    for (const button of [bell, wifi])
      assert.equal(await button.getAttribute('aria-pressed'), String(button === active))
  }
  await check(null)
  for (const button of [bell, wifi, bell]) {
    await button.click()
    await check(button)
  }
  await bell.press('Space')
  await check(null)
  await wifi.click()
  await check(wifi)
  await wifi.click()
  await check(null)
  assert.ok(await page.evaluate(() => window.sounds > 0))

  page.setDefaultTimeout(4000)
  const key = name => page.getByRole('button', { name, exact: true })
  for (const [expanded, other] of [[bell, wifi], [wifi, bell]]) {
    await expanded.click()
    await check(expanded)
    await other.hover()
    await page.getByRole('tooltip').waitFor()
    await expanded.hover()
    await page.getByRole('tooltip').waitFor({ state: 'hidden' })
  }

  const volume = page.getByRole('slider', { name: 'Volume' })
  const bounds = await volume.boundingBox()
  const moveSlider = fraction => page.mouse.move(bounds.x + bounds.width * fraction, bounds.y + bounds.height / 2)
  for (const fraction of [0.8, 0.2]) {
    await page.mouse.move(400, 400)
    await page.locator('.action-bar-base + .os-tooltip-track').evaluate(el =>
      Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))))
    await volume.hover()
    await page.getByRole('tooltip').waitFor()
    await page.mouse.down()
    await page.waitForTimeout(160)
    await moveSlider(fraction)
    const name = 'Volume ' + await volume.inputValue() + '%'
    await page.getByRole('tooltip', { name }).waitFor()
    await page.mouse.up()
    await page.mouse.move(400, 400)
    await page.getByRole('tooltip').waitFor({ state: 'hidden' })
  }

  await check(wifi)
  const trace = () => page.locator('.receiver-scope .receiver-lit').getAttribute('d')
  const initial = await trace()
  await page.waitForTimeout(170)
  assert.notEqual(await trace(), initial)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForTimeout(100)
  const fixed = await trace()
  await page.waitForTimeout(170)
  assert.equal(await trace(), fixed)
  const profiles = new Set([fixed])
  for (const name of ['Port Clementine', 'Mount April', 'Unknown']) {
    const before = await page.evaluate(() => window.sounds)
    await key(name).click()
    await page.waitForTimeout(60)
    assert.equal(await page.evaluate(() => window.sounds), before + 1)
    profiles.add(await trace())
  }
  await page.getByText('Weak signal / Try west').waitFor()
  await key('Locate Western Array').click()
  await page.waitForTimeout(60)
  profiles.add(await trace())
  await key('Unknown').click()
  await page.getByText('34 C / DRY').waitFor()
  await page.waitForTimeout(60)
  profiles.add(await trace())
  assert.equal(profiles.size, 6)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.keyboard.press('Escape')
  await check(null)
  assert.ok(await wifi.evaluate(el => el === document.activeElement))

  const latch = key('Screen latch')
  const screen = page.locator('.extended-glyph-screen')
  for (const delta of [80, -80]) {
    await page.waitForFunction(() => {
      const panel = document.querySelector('.extended-glyph-screen')
      return panel.clientHeight === (panel.inert ? 0 : panel.firstElementChild.offsetHeight)
    })
    await latch.hover()
    const origin = await screen.evaluate(el => el.clientHeight)
    const { x, y, width, height } = await latch.boundingBox()
    await page.mouse.down()
    await page.mouse.move(x + width / 2, y + height / 2 + delta, { steps: 4 })
    assert.equal(await screen.evaluate(el => el.clientHeight), origin + delta)
    await page.mouse.up()
    await check(delta > 0 ? bell : null)
  }
  await latch.click()
  await check(bell)
  await latch.press('Space')
  await check(null)

  await key('Radio').click()
  const device = page.locator('[aria-label="Meridian Acoustics MR 071"]')
  await device.waitFor()
  assert.equal(await page.locator('.desk-window[data-app=Radio]').count(), 0)
  assert.ok(await device.evaluate(element => {
    const rect = element.getBoundingClientRect()
    const stage = element.closest('.preview-stage').getBoundingClientRect()
    return rect.top >= stage.top && rect.left >= stage.left && rect.bottom <= stage.bottom && rect.right <= stage.right
  }))
  const radio = await device.boundingBox()
  const x = radio.x + radio.width * .3
  const y = radio.y + radio.height * .65
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 48, y)
  await page.mouse.up()
  assert.ok(Math.abs((await device.boundingBox()).x - radio.x - 48) < 1)
  await key('Radio').click()
  await device.waitFor({ state: 'hidden' })
  assert.equal(await key('Radio').getAttribute('aria-pressed'), 'false')
  await key('Radio').press('Enter')
  await device.waitFor()
  await key('Station menu').press('Escape')
  await device.waitFor({ state: 'detached' })
  console.log('Application hardware checks passed')
}, () => {
  window.sounds = 0
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.sounds++
    return start.apply(this, args)
  }
})
