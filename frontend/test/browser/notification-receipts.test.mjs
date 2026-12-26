import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { friend, requestId, reset, roomId, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

let origin, fixture
before(async () => { origin = await startSocialPreview(() => fixture) })
after(stopSocialPreview)

const receipt = { kind: 'direct', id: requestId }

function message(id, content, timestamp) {
  return { id, content, userId: friend.id, author: friend.display_name, createdAt: new Date(timestamp).toISOString() }
}

async function conversation(t, failFirst = false, stale = false) {
  const attempts = []
  let polls = 0
  let unread = false
  const notice = { ...receipt, target: friend.id, name: friend.display_name }
  const incoming = message(requestId, 'New message', 2000)
  fixture = { ...reset(), accepted: true, messages: [message(roomId, 'Earlier message', 1000)] }
  fixture.onNotifications = (url, method, body, json) => {
    if (method === 'POST') {
      attempts.push({ body, polls })
      if (failFirst && attempts.length === 1) return json({ message: 'Try again.' }, 503)
      unread = stale && attempts.length === 1
      return json(null, 204)
    }
    if (url.searchParams.has('panel')) return json(unread ? [{
      ...notice, author: incoming.author, preview: incoming.content, invite: false, createdAt: incoming.createdAt,
    }] : [])
    polls++
    return json(unread ? [{ ...notice, count: 1, invites: 0, latestInvite: false }] : [])
  }

  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1320, height: 840 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  t.after(() => assert.deepEqual(errors, []))
  page.setDefaultTimeout(10000)
  await page.clock.install()
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin)
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Lounge').click()
  await button('New Chat').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Aya', exact: true }).click()
  await page.locator('[data-message-id="' + roomId + '"]').waitFor()

  const response = method => page.waitForResponse(result =>
    result.url() === origin + '/api/notifications' && result.request().method() === method)
  async function poll() {
    const [feed] = await Promise.all([response('GET'), page.clock.fastForward(5001)])
    assert.equal(feed.status(), 200)
    return feed.json()
  }
  async function acknowledge(action) {
    const [posted] = await Promise.all([response('POST'), action()])
    assert.equal(posted.status(), 204)
    await page.waitForFunction(() => !document.title.startsWith('(1)'))
  }
  function deliver() {
    fixture.messages.push(incoming)
    unread = true
  }
  return { page, attempts, deliver, poll, acknowledge, response }
}

test('a failed receipt retries after an unchanged notification poll with unchanged DM history', async t => {
  const { page, attempts, deliver, poll, acknowledge, response } = await conversation(t, true)
  deliver()
  const [failed, initial] = await Promise.all([response('POST'), poll()])
  assert.equal(failed.status(), 503)
  await failed.finished()
  await page.waitForFunction(() => document.title.startsWith('(1)'))
  await page.locator('[data-message-id="' + requestId + '"]').waitFor()
  assert.equal(attempts.length, 1)
  assert.deepEqual(attempts[0].body, receipt)
  await acknowledge(async () => assert.deepEqual(await poll(), initial))
  assert.equal(attempts.length, 2)
  assert.deepEqual(attempts[1].body, receipt)
  assert.ok(attempts[1].polls > attempts[0].polls)
  assert.deepEqual(await poll(), [])
  assert.equal(attempts.length, 2)
})

test('a DM arriving behind a sheet stays unread until the conversation is visible again', async t => {
  const { page, attempts, deliver, poll, acknowledge } = await conversation(t)
  await page.locator('button[aria-label="Rooms"]').click()
  const sheet = page.getByRole('dialog')
  await sheet.waitFor()
  deliver()
  const initial = await poll()
  await page.waitForFunction(() => document.title.startsWith('(1)'))
  await page.locator('[data-message-id="' + requestId + '"]').waitFor({ state: 'attached' })
  assert.deepEqual(await poll(), initial)
  assert.deepEqual(attempts, [])
  await acknowledge(() => sheet.getByRole('button', { name: 'Done', exact: true }).click())
  await sheet.waitFor({ state: 'hidden' })
  assert.deepEqual(attempts.map(attempt => attempt.body), [receipt])
  assert.deepEqual(await poll(), [])
})

test('an acknowledged message still in the next feed cannot trigger a tight receipt loop', async t => {
  const { page, attempts, deliver, poll, response, acknowledge } = await conversation(t, false, true)
  deliver()
  const [posted] = await Promise.all([response('POST'), poll()])
  assert.equal(posted.status(), 204)
  await posted.finished()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))))
  assert.equal(attempts.length, 1)
  await acknowledge(poll)
  assert.equal(attempts.length, 2)
})
