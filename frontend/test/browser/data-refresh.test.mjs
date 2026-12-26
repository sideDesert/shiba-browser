import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { friend, requestId, reset, roomId, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

let origin, fixture
before(async () => { origin = await startSocialPreview(() => fixture) })
after(stopSocialPreview)

async function session(t) {
  fixture = { ...reset(), accepted: true }
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  t.after(() => assert.deepEqual(errors, []))
  await page.clock.install()
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  const button = name => page.getByRole('button', { name, exact: true })
  const visited = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.pathname === '/api/rooms') visited.push(url.searchParams.get('action'))
    else if (url.pathname.startsWith('/api/')) visited.push(url.pathname + url.search)
  })
  const response = action => page.waitForResponse(r => new URL(r.url()).searchParams.get('action') === action)
  return { page, button, response, visited }
}

test('minimized chats stop polling while incoming call checks continue and restore revalidates immediately', async t => {
  const { page, button, response, visited } = await session(t)
  await page.goto(origin)
  await button('Lounge').click()
  await button('New Chat').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Aya', exact: true }).click()
  await page.getByText('Start a conversation').waitFor()
  const input = page.getByRole('textbox', { name: 'Message', exact: true })
  await input.fill('Unsent draft')
  const [unchanged] = await Promise.all([response('direct-history'), page.clock.fastForward(5100)])
  assert.equal(unchanged.status(), 304)
  await button('Lounge').click()
  await input.waitFor({ state: 'hidden' })
  visited.length = 0
  fixture.messages.push({ id: requestId, content: 'While away', author: friend.display_name, userId: friend.id,
    createdAt: '2026-01-09T13:02:00Z' })
  await Promise.all([response('session'), page.clock.fastForward(16000)])
  assert.ok(!visited.includes('direct-history'))
  assert.ok(!visited.includes('rooms'))
  const [updated] = await Promise.all([response('direct-history'), button('Lounge').click()])
  assert.equal(updated.status(), 200)
  await page.locator('.aq-bubble').filter({ hasText: 'While away' }).waitFor()
  assert.equal(await input.inputValue(), 'Unsent draft')
})

test('a reconnect catches missed group messages and edits and background tabs still receive call checks', async t => {
  const { page, button, response, visited } = await session(t)
  await page.addInitScript(() => {
    window.EventSource = class {
      constructor() { window.events = this }
      close() {}
    }
  })
  await page.goto(origin)
  await button('Lounge').click()
  await page.getByText('Start a conversation').waitFor()
  const signal = data => page.evaluate(data => window.events.onmessage({ data }), data)
  const [unchanged] = await Promise.all([response('history'), signal('ready')])
  assert.equal(unchanged.status(), 304)
  await page.evaluate(() => window.events.onerror())
  const [fallback] = await Promise.all([response('history'), page.clock.fastForward(5100)])
  assert.equal(fallback.status(), 304)
  fixture.groupMessages.push({ id: roomId, user: friend, user_id: friend.id, content: 'Missed update',
    created_at: '2026-01-09T13:01:00Z' })
  await signal('ready')
  await page.locator('.aq-bubble').filter({ hasText: 'Missed update' }).waitFor()
  fixture.groupMessages[0].content = 'Edited update'
  await signal('messages')
  await page.locator('.aq-bubble').filter({ hasText: 'Edited update' }).waitFor()
  const visibility = hidden => page.evaluate(hidden => {
    Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true })
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  }, hidden)
  await visibility(true)
  visited.length = 0
  await Promise.all([response('session'), page.clock.fastForward(16000)])
  assert.ok(!visited.includes('/api/notifications'))
  assert.ok(!visited.includes('history'))
  await Promise.all([response('history'), visibility(false)])
})
