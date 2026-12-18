import assert from 'node:assert/strict'
import { test } from 'node:test'
import { devices, webkit } from 'playwright-core'
import { watchAudioOutput } from './audio-output.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

test('iPhone sound previews wait for audio, report a blocked start and retry on tap', async t => {
  const fixture = reset()
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  const browser = await webkit.launch()
  t.after(() => browser.close())
  const page = await browser.newPage(devices['iPhone 15'])
  page.setDefaultTimeout(5000)
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.addInitScript(watchAudioOutput)
  await page.goto(origin)
  const tap = name => page.getByRole('button', { name, exact: true }).tap()
  await tap('Open Settings')
  const sounds = { name: 'Sounds', exact: true }
  await page.getByRole('button', sounds).or(page.getByRole('tab', sounds)).tap()
  const preview = name => tap('Play ' + name + ' sound')
  await preview('messages')
  await page.waitForFunction(() => window.audioPeaks.length === 1)
  await page.evaluate(async () => {
    const audio = window.notificationAudio
    await audio.suspend()
    const resume = audio.resume.bind(audio)
    audio.resume = () => new Promise(resolve => setTimeout(() => resolve(resume()), 180))
  })
  await preview('room invites')
  await page.waitForFunction(() => window.audioPeaks.length === 2)
  await page.evaluate(async () => {
    const audio = window.notificationAudio
    await audio.suspend()
    audio.resume = () => Promise.reject(new DOMException('Blocked', 'NotAllowedError'))
  })
  await preview('friend requests')
  await page.getByText('Couldn’t play sound. Try again.').first().waitFor()
  assert.equal(await page.evaluate(() => window.sounds.length), 2)
  await page.evaluate(() => { delete window.notificationAudio.resume })
  for (const name of ['friend requests', 'remote handover', 'room joins', 'room leaves']) await preview(name)
  await page.waitForFunction(() => window.audioPeaks.length === 6)
  const result = await page.evaluate(() => ({ starts: window.sounds, peaks: window.audioPeaks }))
  t.diagnostic(JSON.stringify(result))
  assert.deepEqual(result.starts, [265, 734, 734, 500, 505, 435])
  assert.ok(result.peaks.every(peak => peak > .01))
})
