import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, devices, webkit } from 'playwright-core'
import { serveFixture } from './fixture.mjs'
import { fixture } from './screening-fixture.mjs'

async function addTracks(page) {
  await page.waitForFunction(() => window.mediaVolume > 0)
  await page.evaluate(() => {
    const master = window.mediaVolume
    window.levels = {}
    const track = name => ({
      attach() {}, detach() {},
      setVolume(level) { window.levels[name] = Math.round(100 * level / master) },
    })
    const cinema = { id: 'film', track: track('film'), voice: false, participantId: 'browser', speaking: true }
    const voice = { id: 'mic', track: track('maya'), voice: true, participantId: 'maya' }
    window.speak = speaking => window.changeCall({ audio: [cinema, { ...voice, speaking }] })
    window.speak(true)
  })
}

test('live mixer ducks only for audible speech after opt-in, including in fullscreen', async t => {
  const open = await serveFixture(t, 'audio-mixer', fixture, '<main></main>')
  for (const mobile of [true, false]) {
    await t.test(mobile ? 'mobile' : 'desktop', async t => {
      const options = mobile ? devices['iPhone 15'] : { viewport: { width: 1320, height: 840 } }
      const page = await open(t, mobile ? webkit : chromium, { ...options, reducedMotion: 'reduce' }, 15000)
      const button = name => page.getByRole('button', { name, exact: true })
      const press = name => mobile ? button(name).tap() : button(name).click()
      const slider = name => page.getByRole('slider', { name: name + ' volume', exact: true })
      const levels = async (film, maya) => assert.deepEqual(await page.evaluate(() => window.levels), { film, maya })
      await addTracks(page)
      if (mobile) await press('Show call controls')
      await press('Mute mic')
      await press('More controls')
      await press('Audio mixer')
      await levels(100, 100)
      await press('Mute Cinema for me')
      await levels(0, 100)
      await press('Unmute Cinema for me')
      await slider('Cinema').fill('50')
      await levels(50, 100)
      await press('Lower film during speech · Off')
      await levels(15, 100)
      await press('Mute Maya for me')
      await levels(50, 0)
      await press('Unmute Maya for me')
      await levels(15, 100)
      await slider('Friends').fill('0')
      await levels(50, 0)
      await slider('Friends').fill('60')
      await levels(15, 60)
      await slider('Maya').fill('50')
      await levels(15, 30)
      const before = await page.evaluate(() => window.screeningCommits)
      await page.evaluate(() => window.speak(false))
      await levels(50, 30)
      assert.equal(await page.evaluate(() => window.screeningCommits), before)
      await press('Back')
      await press('Cameras')
      const cameras = page.getByRole('dialog', { name: 'Cameras' })
      await cameras.getByRole('button', { name: 'Pin Maya' }).click()
      await press('Done')
      assert.equal(await button('Unpin Maya').getAttribute('aria-pressed'), 'true')
      await page.evaluate(() => window.changeCall({ audioBlocked: true, audio: [] }))
      assert.equal(await button('Enable audio').count(), 0)
      await page.evaluate(() => window.speak(true))
      await button('Enable audio').waitFor({ state: 'attached' })
      await page.evaluate(() => window.changeCall({ audio: [] }))
      await button('Enable audio').waitFor({ state: 'detached' })
      await page.reload()
      await addTracks(page)
      if (mobile) {
        await page.setViewportSize({ width: 320, height: 568 })
        await page.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }))
      }
      await press('Expand browser stream')
      await press('Video options')
      await press('Audio mixer')
      const ducked = await page.evaluate(() => window.levels.film)
      await press('Lower film during speech · On')
      assert.ok(await page.evaluate(() => window.levels.film) > ducked)
      await press('Done')
      await press('Exit fullscreen')
      await press('Stop Browser')
      if (mobile) await press('Show call controls')
      await press('More controls')
      await press('Audio mixer')
      assert.equal(await button('Lower film during speech · Off').getAttribute('aria-pressed'), 'false')
      assert.deepEqual(await page.evaluate(() => window.inputs), [])
    })
  }
})

test('the mobile mixer fits long names and keeps the last voice reachable', async t => {
  const open = await serveFixture(t, 'screening', fixture, '<main></main>', ['src/application/service/service.tsx'])
  const page = await open(t, webkit, { ...devices['iPhone 15'], reducedMotion: 'reduce' }, 15000)
  const button = name => page.getByRole('button', { name, exact: true })
  for (const [width, height] of [[393, 659], [734, 343], [320, 568]]) {
    await page.setViewportSize({ width, height })
    await button('More controls').tap()
    await button('Audio mixer').tap()
    const dialog = page.getByRole('dialog', { name: 'Audio mixer' })
    assert.ok(await dialog.locator('.aq-sheet-body').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await button('Mute Guest 5 for me').tap()
    await button('Unmute Guest 5 for me').tap()
    await button('Done').tap()
  }
})
