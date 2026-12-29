import assert from 'node:assert/strict'
import test from 'node:test'
import { testPage } from './fixture.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

test('tooltip motors wake suspended audio, skip stale hovers and respect mute', async t => {
  const origin = await startSocialPreview(reset)
  t.after(stopSocialPreview)
  const page = await testPage(t, { viewport: { width: 1320, height: 840 } })
  page.setDefaultTimeout(6000)
  await page.addInitScript(() => {
    localStorage.setItem('shiba.guest.greeted', '1')
    const suspend = AudioContext.prototype.suspend
    AudioContext.prototype.suspend = function () {
      window.audio = this
      return suspend.call(this)
    }
    window.cues = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.cues.push([this.context.state, Math.round(this.buffer.duration * 1000)])
      return start.apply(this, args)
    }
  })
  await page.goto(origin + '/welcome')
  await page.waitForFunction(() => window.audio && window.audio.state === 'suspended')
  const hover = async name => {
    await page.locator('.desktop-dock').getByRole('button', { name }).hover()
    const tooltip = page.getByRole('tooltip').filter({ hasText: name })
    await tooltip.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  }
  const leave = async () => {
    await page.mouse.move(12, 200)
    await page.locator('.desktop-dock [role=tooltip]').waitFor({ state: 'detached' })
  }
  const cues = () => page.evaluate(() => window.cues.splice(0))

  await hover('Lounge')
  await hover('Radio')
  await leave()
  assert.deepEqual(await cues(), [['running', 100], ['running', 140], ['running', 80]])

  await page.evaluate(async () => {
    await window.audio.suspend()
    window.audio.resume = () => new Promise(resolve => {
      window.audio.addEventListener('statechange', resolve, { once: true })
    })
  })
  await hover('Lounge')
  await leave()
  await page.waitForTimeout(150)
  await page.evaluate(() => { delete window.audio.resume })
  await page.keyboard.press('Shift')
  await page.waitForFunction(() => window.audio.state === 'running')
  await hover('Lounge')
  await leave()
  assert.deepEqual(await cues(), [['running', 100], ['running', 80]])

  await page.evaluate(() => localStorage.setItem('shiba.sound.all', 'off'))
  await hover('Lounge')
  await leave()
  assert.deepEqual(await cues(), [])

  await page.getByRole('slider', { name: 'Volume' }).press('Home')
  await page.evaluate(() => localStorage.removeItem('shiba.sound.all'))
  await hover('Radio')
  await leave()
  assert.deepEqual(await cues(), [])
})
