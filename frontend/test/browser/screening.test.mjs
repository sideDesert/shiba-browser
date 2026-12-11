import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

async function setup(t, viewport) {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
  t.after(() => server.close())
  await server.listen()
  const devOrigin = 'http://127.0.0.1:' + server.httpServer.address().port
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport })
  t.after(() => page.close())
  return { page, devOrigin }
}

test('screening controls preserve roster resizing, participant focus and field note navigation', async t => {
  const { page, devOrigin } = await setup(t, { width: 1280, height: 800 })
  await page.goto(devOrigin + '/playground?component=room-layouts')
  const roster = page.getByRole('complementary', { name: 'Participants' })
  const divider = page.getByRole('separator', { name: 'Resize participant videos' })
  await page.waitForLoadState('networkidle')
  const width = (await roster.boundingBox()).width
  await divider.press('ArrowLeft')
  await page.waitForFunction(initial => document.querySelector('.room-concept-roster').getBoundingClientRect().width !== initial, width, { timeout: 3000 })
  const you = roster.getByRole('article', { name: 'You', exact: true })
  await you.getByRole('button', { name: 'Minimize You video' }).press('Enter')
  const restore = you.getByRole('button', { name: 'Restore You video' })
  assert.ok(await restore.evaluate(el => el === document.activeElement))
  await restore.press('Enter')
  await you.getByRole('button', { name: 'Turn camera off' }).press('Enter')
  await you.getByRole('button', { name: 'Turn camera on' }).waitFor({ state: 'attached' })
  await page.getByRole('button', { name: 'Minimize all videos' }).click()
  await roster.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'Restore all videos' }).click()
  await roster.waitFor()
  await page.getByRole('button', { name: 'Leave call' }).click()
  await page.getByRole('button', { name: 'Rejoin call' }).click()
  await roster.waitFor()

  await page.goto(devOrigin + '/playground?component=browser-room')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Next field note' }).click()
  await page.getByRole('heading', { name: 'The garden after rain' }).waitFor()
  await page.getByRole('button', { name: 'Previous field note' }).click()
  await page.getByRole('heading', { name: 'Beyond the harbor' }).waitFor()
  assert.ok(await page.getByRole('button', { name: 'Previous field note' }).isDisabled())
})

test('narrow cinema cards use the available width and expose their people by keyboard', async t => {
  const { page, devOrigin } = await setup(t, { width: 390, height: 840 })
  await page.goto(devOrigin + '/playground?component=cinema&data=worst')
  await page.waitForLoadState('networkidle')
  const card = page.locator('.cinema-highlight-card').first()
  const title = card.getByRole('heading').first()
  assert.ok(await title.evaluate(el => el.clientWidth >= el.parentElement.clientWidth - 1 && getComputedStyle(el).borderTopWidth === '0px'))
  const trigger = card.getByRole('button', { name: 'People in ' + await title.textContent(), exact: true })
  await trigger.press('Enter')
  const people = page.getByRole('dialog', { name: await title.textContent(), exact: true })
  await people.getByRole('heading', { name: 'In screening', exact: false }).waitFor()
  await page.keyboard.press('Escape')
  await people.waitFor({ state: 'hidden' })
  assert.ok(await trigger.evaluate(el => el === document.activeElement))
})
