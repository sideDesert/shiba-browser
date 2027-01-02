import assert from 'node:assert/strict'
import { test } from 'node:test'
import { devices, webkit } from 'playwright-core'
import { testPage } from './fixture.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'
import { signIn } from '../../scripts/preview.mjs'
import { ratio, pixels, background, foreground } from '../../scripts/contrast.mjs'

test('Handbook stays accessible to guests and members on /welcome', async t => {
  const fixture = { ...reset(), accepted: true }
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  for (const device of ['iPhone 15', 'iPad Pro 11 landscape']) {
    const page = await testPage(t, { ...devices[device], reducedMotion: 'reduce' }, webkit)
    page.setDefaultTimeout(12000)
    const button = name => page.getByRole('button', { name, exact: true })
    const open = async () => {
      await page.goto(origin + '/welcome', { waitUntil: 'domcontentloaded' })
      await button('Start tour').waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, device)
      await button('Lounge chapter').tap()
      await button('Open Lounge').tap()
    }
    await open()
    await button('Continue with Google').waitFor()
    await signIn(page, origin)
    await open()
    await button('Lounge profile').waitFor()
    if (device === 'iPhone 15') await button('Rooms').tap()
    await button('Log out').tap()
    await button('Continue with Google').waitFor()
    await page.close()
  }
})

test('Guest footer actions stay tappable beside the touch resize grip', async t => {
  const origin = await startSocialPreview(reset)
  t.after(stopSocialPreview)
  const page = await testPage(t, { ...devices['Pixel 5'], reducedMotion: 'reduce', colorScheme: 'light' })
  page.setDefaultTimeout(12000)
  const corner = async (name, trial = false) => {
    const action = page.getByRole('button', { name, exact: true })
    await action.tap({ trial: true })
    const { width, height } = await action.boundingBox()
    await action.tap({ position: { x: width - 6, y: height - 6 }, trial })
  }
  await page.goto(origin + '/welcome')
  const mark = page.getByRole('button', { name: 'Resize Handbook from bottom right' }).locator('svg')
  assert.ok(ratio(await foreground(mark), background(await pixels(mark))) >= 3)
  await corner('Start tour')
  await corner('Open Lounge')
  await corner('Continue with Google', true)

  const frame = page.locator('.aqua-window')
  const before = await frame.boundingBox()
  const x = Math.round(before.x + before.width) - 36
  const y = Math.round(before.y + before.height) - 12
  const session = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
  await touch('touchStart', { x, y })
  await touch('touchMove', { x: x - 32, y: y - Math.round(before.height) + 260 })
  await page.waitForFunction(() => document.querySelector('.aqua-window').offsetHeight === 260)
  await touch('touchEnd')
  assert.ok(Math.abs((await frame.boundingBox()).width - before.width + 32) <= 1)
  await page.getByText('Talk while you watch').scrollIntoViewIfNeeded()
  assert.ok(await frame.locator('.login-panel > div').evaluate(el => el.scrollTop > 0 && el.scrollWidth <= el.clientWidth))
  await page.getByRole('link', { name: 'Privacy' }).tap({ trial: true })
  await corner('Continue with Google', true)
})

test('At minimum size the Handbook can scroll from its chapters through the copy to the footer', async t => {
  const origin = await startSocialPreview(reset)
  t.after(stopSocialPreview)
  const page = await testPage(t, { ...devices['Pixel 5'], viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(15000)
  await page.goto(origin + '/welcome')
  const button = name => page.getByRole('button', { name, exact: true })
  const grip = button('Resize Handbook from bottom right')
  await grip.focus()
  for (const key of ['ArrowLeft', 'ArrowUp']) {
    for (let i = 0; i < 20; i++) await page.keyboard.press('Shift+' + key)
  }
  const frame = page.locator('[data-app="Handbook"]')
  assert.deepEqual(await frame.evaluate(el => [el.offsetWidth, el.offsetHeight]), [200, 132])
  await button('SideDesert chapter').tap()
  const title = frame.getByRole('heading', { name: 'A note from SideDesert' })
  await title.scrollIntoViewIfNeeded()
  assert.ok(await title.evaluate(el => {
    const box = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
  }))
  const coffee = frame.getByRole('link', { name: 'Buy me a coffee' })
  const hit = await coffee.evaluate(link => {
    link.scrollIntoView({ block: 'end' })
    const { right, bottom } = link.getBoundingClientRect()
    const corner = document.elementFromPoint(right - 1, bottom - 1)
    return [corner && !corner.closest('[data-resize-handle]'), link.contains(document.elementFromPoint(right - 6, bottom - 6))]
  })
  assert.deepEqual(hit, [true, true])
  await coffee.tap({ trial: true })
  await button('First page').tap()
  await button('Start tour').tap()
  await button('Open Lounge').waitFor()
  const position = () => frame.locator('article').evaluate(el => Math.abs(el.getBoundingClientRect().top - el.parentElement.getBoundingClientRect().top))
  assert.ok(await position() < 1)
  await button('Next page').press('Enter')
  await button('Open Radio').waitFor()
  assert.ok(await position() < 1)
  assert.ok(await button('Next page').evaluate(el => el.matches(':focus')))
  assert.equal(await frame.locator('.desk-window-body').evaluate(el => el.scrollTop), 0)
})
