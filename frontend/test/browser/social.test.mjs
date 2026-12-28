import { smallSettingsTests } from './small-settings.mjs'
import { observeShutter } from './shutter-observer.mjs'
import { photoTests } from './chat-images.mjs'
import { loungeSoundTests } from './lounge-sound.mjs'
import { chatKeyboardTests } from './chat-keyboard.mjs'
import { checkTouchTarget } from './touch-target.mjs'
import { multiplayerTests } from './multiplayer.mjs'
import sharp from 'sharp'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium, devices, webkit } from 'playwright-core'
import { reset, code, startSocialPreview, stopSocialPreview, roomId, friend, requestId } from './social-preview.mjs'

let origin, fixture
before(async () => { origin = await startSocialPreview(() => fixture) })
after(stopSocialPreview)

async function session(t, mobile = false, path = '/', options = {}) {
  fixture = { ...reset(), accepted: true }
  const browser = await (mobile ? webkit : chromium).launch()
  t.after(() => browser.close())
  const context = await browser.newContext(mobile ? devices['iPhone 15'] : { viewport: { width: 1320, height: 840 }, ...options })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  t.after(() => assert.deepEqual(errors, []))
  page.setDefaultTimeout(6000)
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  const button = name => page.getByRole('button', { name, exact: true })
  const open = async () => {
    await page.goto(origin + path)
    if (path === '/') await button('Lounge').click()
    await page.getByText('Start a conversation').waitFor()
  }
  return { page, open, button, origin, fixture, input: page.getByRole('textbox', { name: 'Message' }) }
}

for (const mobile of [false, true]) test('Lounge sends group messages and joins by code on ' + (mobile ? 'phone' : 'desktop'), async t => {
  const { page, open, button, input } = await session(t, mobile)
  await open()
  await input.fill('Watch together')
  await button('Send').click()
  await page.locator('.aq-bubble').getByText('Watch together').waitFor()
  assert.equal(fixture.groupSend.content, 'Watch together')
  await button('Rooms').click()
  await button('Join room').click()
  await page.getByLabel('Invite code').fill(code)
  await button('Join room').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.ok(fixture.joined)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})

test('phone Appearance steppers stay inside separate rows and Reset is reachable', async t => {
  const { page, button } = await session(t, false, '/', { hasTouch: true, isMobile: true, viewport: { width: 393, height: 696 } })
  await page.goto(origin)
  await button('Settings').tap()
  const settings = page.locator('.sv-back:not([inert]) .settings-study')
  await settings.waitFor({ timeout: 15000 })
  for (const section of ['Hardware', 'Display', 'Dock', 'Windows', 'Action bar']) {
    await settings.getByRole('button', { name: section, exact: true }).tap()
    const rows = settings.locator('.picture-option')
    await rows.first().waitFor()
    const overflow = await rows.evaluateAll(rows => rows.filter(row => {
      const bounds = row.getBoundingClientRect()
      return [...row.querySelectorAll('button')].some(button => {
        const box = button.getBoundingClientRect()
        return box.top < bounds.top || box.bottom > bounds.bottom ||
          box.left < bounds.left || box.right > bounds.right
      })
    }).map(row => row.dataset.field))
    assert.deepEqual(overflow, [], section)
    await settings.locator('.picture-actions button').tap()
    await settings.getByRole('button', { name: 'Back', exact: true }).tap()
  }
})

test('folded phone chat keeps a full touch target and opens the selected conversation', async t => {
  const { page, open, button, input } = await session(t, true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 402, height: 874 })
  await open()
  const title = button('Film club')
  await title.tap()
  assert.equal(await title.getAttribute('aria-expanded'), 'false')
  await checkTouchTarget(title)
  await page.setViewportSize({ width: 320, height: 568 })
  await checkTouchTarget(title)
  await title.tap()
  await checkTouchTarget(input)
  await title.tap()
  await button('New Chat').tap()
  const dialog = page.getByRole('dialog')
  const current = dialog.getByRole('button', { name: 'Film club', exact: true })
  const next = dialog.getByRole('button', { name: 'Aya', exact: true })
  await checkTouchTarget(current)
  await checkTouchTarget(next)
  assert.equal(await current.getAttribute('aria-pressed'), 'true')
  assert.equal(await current.evaluate(el => getComputedStyle(el).fontSize), '16px')
  const search = await dialog.locator('label').first().boundingBox()
  const first = await current.boundingBox()
  const second = await next.boundingBox()
  assert.ok(Math.abs(first.y - search.y - search.height) < 1)
  assert.ok(Math.abs(second.y - first.y - first.height) < 1)
  await next.tap()
  await button('Aya').waitFor()
  await checkTouchTarget(input)
})

test('Lounge keeps adjacent iPhone targets separate and field padding tappable', async t => {
  const { page, open, button, input } = await session(t, true)
  await open()
  await page.setViewportSize({ width: 320, height: 568 })
  for (const tool of ['New Chat', 'Friends', 'Rooms', 'Invites', 'Start Screening']) await checkTouchTarget(button(tool))
  await page.setViewportSize({ width: 393, height: 852 })
  await button('New Chat').tap()
  const sheet = page.getByRole('dialog')
  for (const row of await sheet.getByRole('button').all()) await checkTouchTarget(row)
  await button('Done').tap()
  await checkTouchTarget(input)
  await checkTouchTarget(button('Attach image'))
  await input.fill('Check targets')
  await checkTouchTarget(button('Send'))
  await button('Send').tap()
  await page.setViewportSize({ width: 568, height: 320 })
  await page.locator('.aq-bubble').waitFor()
  await checkTouchTarget(button('Reply to You'))
  await checkTouchTarget(button('Message options'))
  await button('Reply to You').tap()
  await page.locator('.aq-quote').evaluate(el => Promise.all(el.parentElement.getAnimations().map(a => a.finished)))
  await checkTouchTarget(button('Cancel reply'))
  await checkTouchTarget(input)
  await checkTouchTarget(button('Attach image'))
  await checkTouchTarget(button('Send'))
  await button('Cancel reply').tap()
  await page.setViewportSize({ width: 393, height: 852 })
  await button('Rooms').tap()
  const search = page.getByRole('textbox', { name: 'Search rooms' })
  await checkTouchTarget(search)
  const box = await search.boundingBox()
  await page.touchscreen.tap(box.x + 30, box.y - 7)
  assert.ok(await search.evaluate(el => el === document.activeElement))
  const dialog = page.getByRole('dialog')
  for (const row of await dialog.getByRole('button').all()) await checkTouchTarget(row)
})

test('a deep link preserves group drafts when switching to direct chat', async t => {
  const { page, open, button, input } = await session(t, false, '/rooms/' + roomId)
  await open()
  await input.fill('group draft')
  await button('Aya').click()
  await page.waitForURL(origin + '/')
  await input.fill('Private')
  await button('Send').click()
  await page.locator('.aq-bubble').getByText('Private').waitFor()
  assert.equal(fixture.directSend.content, 'Private')
  await button('Film club').first().click()
  await page.locator('input[aria-label="Message"][value="group draft"]').waitFor()
})

test('Friends searches from the empty state and closes with Escape', async t => {
  const { page, open, button } = await session(t)
  fixture.accepted = false
  await open()
  await button('Friends').click()
  const dialog = page.getByRole('dialog', { name: 'Friends' })
  await dialog.getByText('No friends yet.').waitFor()
  const search = dialog.getByRole('textbox', { name: 'Find a friend' })
  await search.fill('Mika')
  await dialog.getByRole('button', { name: 'Copy ID #100007' }).waitFor()
  assert.equal(await dialog.getByRole('button', { name: 'Add friend' }).count(), 2)
  await search.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
})

test('incoming friend requests accept through the authenticated API', async t => {
  const { page, open, button } = await session(t)
  fixture.accepted = false
  await open()
  await button('Aya · Friend').click()
  await button('Accept').click()
  await button('Aya').first().waitFor()
  assert.ok(fixture.accepted)
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
})

test('a live notification opens the correct direct conversation', async t => {
  const { page, button } = await session(t)
  const notice = { id: requestId, kind: 'direct', name: 'Aya', target: friend.id }
  fixture.onNotifications = (url, method, body, json) => json([url.searchParams.has('panel')
    ? { ...notice, author: 'Aya', preview: 'Incoming', invite: false, createdAt: new Date().toISOString() }
    : { ...notice, count: 1, invites: 0, latestInvite: false }])
  await page.goto(origin)
  await button('Notifications').click()
  await page.locator('.notice-body').getByText('Incoming').waitFor()
  await button('OPEN CHAT').click()
  await page.locator('.aq-body').getByText('Aya', { exact: true }).first().waitFor()
  await page.getByText('Start a conversation').waitFor()
})

test('Lounge remembers my icon and finds messages without losing drafts', async t => {
  const { page, open, button, input } = await session(t)
  await open()
  await button('My icon').click()
  await button('Sprout').click()
  await button('Sprout').and(page.locator('[aria-pressed=true]')).waitFor()
  assert.equal(fixture.icon, 'leaf')
  await page.evaluate(() => localStorage.clear())
  await button('Done').click()
  await open()
  await input.fill('First message')
  await button('Send').click()
  await page.locator('.aq-line [data-art="leaf"]').waitFor()
  await input.fill('draft')
  await button('New Chat').click()
  await button('Search this chat').click()
  await page.getByRole('textbox', { name: 'Search this chat' }).fill('first')
  await page.getByText('1/1', { exact: true }).waitFor()
  await page.locator('.aq-compose').getByRole('button', { name: 'Done' }).click()
  assert.equal(await input.inputValue(), 'draft')
})

test('group messages support receipts, editing and confirmed deletion', async t => {
  const { page, open, button, input } = await session(t)
  await open()
  await input.fill('Original')
  await button('Send').click()
  await button('Message options').click()
  await page.getByText('Read by 1').waitFor()
  await button('Edit message').click()
  await page.getByRole('textbox', { name: 'Edit message' }).fill('Edited')
  await button('Save message').click()
  await page.locator('.aq-bubble').getByText('Edited').waitFor()
  assert.equal(fixture.groupMessages[0].content, 'Edited')
  await button('Message options').click()
  await button('Delete message').click()
  await button('Delete for everyone').click()
  await page.getByText('Start a conversation').waitFor()
  assert.ok(fixture.groupMessages[0].is_deleted)
})

test('room settings and invite links are reachable through Rooms', async t => {
  const { page, open, button } = await session(t)
  await open()
  await button('Rooms').click()
  await button('Film club · Settings').click()
  await page.getByRole('textbox', { name: 'Room name' }).waitFor()
  assert.ok(await button('Save').isDisabled())
  await button('Delete room').click()
  await button('Cancel').click()
  await button('View members').click()
  await button('Back').click()
  await button('Invite friends').click()
  await button('Replace invite link').click()
  await button('Confirm new link').click()
  await page.locator('input[value="New_9ysWLqe54P"]').waitFor()
  await button('Done').click()
  await button('Rooms').click()
  await button('Join room').click()
  await page.getByLabel('Invite code or link').fill(origin + '/join/' + code)
  await button('Join room').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.ok(fixture.joined)
})

photoTests(session)

test('call moderators can mute and remove a connected participant', async t => {
  const { open, button } = await session(t)
  fixture.room.screening_viewers = 2
  await open()
  await button('Mika').click()
  await button('Info…').click()
  await button('Mute in call').click()
  await button('Unmute in call').waitFor()
  assert.equal(fixture.muted, true)
  await button('Remove from call').click()
  assert.ok(!fixture.kicked)
  await button('Confirm: Remove from call').click()
  await button('Unmute in call').waitFor({ state: 'hidden' })
  assert.ok(fixture.kicked)
})

test('a room member can be added without searching again', async t => {
  const { page, open, button } = await session(t)
  await open()
  await button('Mika').locator('[data-art="flower"]').waitFor()
  await button('Mika').click()
  await button('Info…').click()
  await button('Add friend').click()
  await page.getByText('Request sent', { exact: true }).waitFor()
  assert.ok(fixture.sent)
})

test('Account confirms data deletion and handles owned rooms', async t => {
  const { page, button } = await session(t)
  await page.goto(origin)
  await button('Settings').click()
  await page.getByRole('tab', { name: 'Account' }).click()
  await button('Manage data').click()
  await button('Reset browser').click()
  await button('Cancel').click()
  assert.ok(!fixture.resetBrowser)
  await button('Reset browser').click()
  await button('Confirm browser reset').click()
  await page.getByRole('status', { name: 'Browser reset requested' }).waitFor()
  assert.ok(fixture.resetBrowser)
  fixture.ownsRoom = true
  await button('Delete account').click()
  await button('Confirm account deletion').click()
  await page.getByRole('alert', { name: 'Transfer your rooms first' }).waitFor()
  assert.ok(!fixture.deletedAccount)
  fixture.ownsRoom = false
  await button('Confirm account deletion').click()
  await page.waitForURL(origin + '/login')
  assert.ok(fixture.deletedAccount)
})

test('Account loads and saves the signed-in profile', async t => {
  const { page, button } = await session(t)
  await page.goto(origin)
  await button('Settings').click()
  await page.getByRole('tab', { name: 'Account' }).click()
  const field = page.getByRole('textbox', { name: 'Display name' })
  await field.waitFor()
  assert.equal(await field.inputValue(), 'Rowan')
  await field.fill('Kei')
  await button('Save changes').click()
  await button('Save changes').waitFor({ state: 'hidden' })
  assert.equal(fixture.profile.display_name, 'Kei')
})

test('Lounge updates call, screening and unavailable states without waiting for polling', async t => {
  const { page, open, button } = await session(t)
  await page.addInitScript(() => {
    window.EventSource = class {
      constructor(url) {
        if (url.includes('action=events')) window.roomEvents = this
      }
      close() {}
    }
  })
  await open()
  await button('Start Screening').waitFor()
  async function change(state, count, action, text) {
    fixture.room.screening_state = state
    fixture.room.screening_viewers = count
    fixture.room.presence_unavailable = !state
    await page.evaluate(() => window.roomEvents.onmessage({ data: 'browser' }))
    await button(action).waitFor()
    await page.getByText(text, { exact: true }).waitFor()
    assert.equal(await page.locator('.aq-nav [data-state="call"], .aq-nav [data-state="screening"]').count(), count ? 1 : 0)
  }
  await change('call', 2, 'Join Call', '2 in call')
  await change('screening', 2, 'Join Screening', '2 watching')
  await change('call', 1, 'Join Call', '1 in call')
  await change(undefined, undefined, 'Retry Status', 'Status unavailable')
  await change('idle', undefined, 'Start Screening', 'No screening active')
  await change('call', 1, 'Join Call', '1 in call')
  fixture.room.screening_state = 'idle'
  fixture.room.screening_viewers = undefined
  await button('Join Call').click()
  await button('Start Screening').waitFor()
  assert.equal(fixture.joinAttempts ?? 0, 0)
  assert.equal(await page.getByText('This screening has ended.', { exact: true }).count(), 0)
})

multiplayerTests(session)

test('Lounge keeps long names and message actions within their panels', async t => {
  const { page, open, button, input } = await session(t)
  fixture.room.name = 'InternationalFilmFestival'.repeat(4)
  fixture.members[1] = { ...fixture.members[1], user: { ...fixture.members[1].user, display_name: 'LongDisplayName'.repeat(3) } }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open()
  await input.fill('A message with actions')
  await button('Send').click()
  await button('Message options').click()
  await page.getByText('Read by 1').waitFor()
  for (const width of [1320, 800, 535, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    const overflow = await page.locator('.aq-lobby :is(.aq-bar,.aq-heading,.aq-content,.aq-list,.aq-log,.aq-compose,.aq-actions):visible')
      .evaluateAll(nodes => nodes.filter(el => el.scrollWidth > el.clientWidth + 1)
        .map(el => [el.classList[0], el.scrollWidth - el.clientWidth]))
    assert.deepEqual(overflow, [], 'Overflow at ' + width + ': ' + JSON.stringify(overflow))
  }
  await button('Delete message').click()
  await button('Cancel').click()
  await page.getByText('A message with actions').waitFor()
})

test('Lounge opens long phone chats at the newest message without mounting hidden panels', async t => {
  const { page, button } = await session(t, true)
  const sprite = page.waitForResponse(response => response.url().includes('/assets/aqua-'))
  const now = Date.now()
  fixture.groupMessages = Array.from({ length: 40 }, (_, i) => ({
    id: crypto.randomUUID(), user_id: friend.id, user: friend, content: 'History message ' + (40 - i),
    created_at: new Date(now - i * 1000).toISOString(),
  }))
  await page.goto(origin)
  await button('Lounge').tap()
  await page.getByText('History message 40').waitFor()
  await page.waitForFunction(() => {
    const log = document.querySelector('.aq-log')
    return log.scrollTop > 0 && log.scrollHeight - log.clientHeight - log.scrollTop < 2
  })
  assert.equal(await page.locator('.aq-stack .aq-panel').count(), 0)
  const sheet = await sprite
  assert.ok((await sheet.body()).length < 200 * 1024, sheet.url())
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.locator('.aq-stack .aq-panel').first().waitFor()
})

test('Lounge keeps the composer visible through phone rotation', async t => {
  const { page, open, input } = await session(t, true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open()
  await page.setViewportSize({ width: 852, height: 393 })
  await page.locator('.sv-front[data-position=Right]').waitFor()
  const field = await input.boundingBox()
  const chat = await page.locator('.aq-chat:visible').boundingBox()
  assert.ok(field.y >= chat.y && field.y + field.height <= chat.y + chat.height)
  assert.ok((await page.locator('.aq-log:visible').boundingBox()).height > field.height)
  await page.setViewportSize({ width: 393, height: 852 })
  await page.locator('.sv-front[data-position=Bottom]').waitFor()
})

chatKeyboardTests(session)
loungeSoundTests(session)
smallSettingsTests(session)

test('iOS shows installation steps only in a browser tab', async t => {
  const { page, button } = await session(t, true)
  await page.goto(origin, { timeout: 30000 })
  await button('Notifications').click()
  const install = button('Install Shiba')
  await install.tap()
  const steps = page.getByText('Add to Home Screen', { exact: true })
  await steps.waitFor()
  assert.equal(await install.getAttribute('aria-expanded'), 'true')
  await install.tap()
  await steps.waitFor({ state: 'hidden' })
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await page.reload()
  await button('Notifications').click()
  await page.locator('.notice-summary').waitFor()
  assert.equal(await install.count(), 0)
})

test('browser alerts opt in from the drawer and a push click opens the DM', async t => {
  const { page, button } = await session(t)
  await page.addInitScript(() => {
    let subscription
    Object.defineProperty(Notification, 'permission', { get: () => subscription ? 'granted' : 'default' })
    Notification.requestPermission = async () => 'granted'
    PushManager.prototype.getSubscription = async () => subscription ?? null
    PushManager.prototype.subscribe = async options => {
      if (!options.userVisibleOnly || options.applicationServerKey.length !== 65) throw Error('Unexpected subscription options')
      subscription = { endpoint: 'https://fcm.googleapis.com/test', toJSON: () => ({ keys: { auth: 'a', p256dh: 'b' } }),
        unsubscribe: async () => { subscription = undefined; return true } }
      return subscription
    }
  })
  let endpoint = ''
  await page.route('**/api/notifications?push=1', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { endpoint, publicKey: 'A'.repeat(87) } })
    endpoint = route.request().postDataJSON().endpoint ?? ''
    return route.fulfill({ status: 204 })
  })
  await page.goto(origin)
  await button('Notifications').click()
  const alerts = button('Browser alerts')
  assert.equal(await button('Install Shiba').count(), 0)
  await alerts.press('Space')
  await alerts.and(page.locator('[aria-pressed=true]')).waitFor()
  assert.equal(endpoint, 'https://fcm.googleapis.com/test')
  await alerts.click()
  await alerts.and(page.locator('[aria-pressed=false]')).waitFor()
  assert.equal(endpoint, '')
  await page.goto(origin + '/#notice=direct:' + friend.id)
  await page.reload()
  await page.locator('.aq-body').getByText('Aya', { exact: true }).first().waitFor()
})

test('two background tabs share one notification ping across push, polling and retries', async t => {
  fixture = { ...reset(), accepted: true }
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext()
  context.setDefaultTimeout(6500)
  await context.addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  const tabs = [await context.newPage(), await context.newPage()]
  for (const tab of tabs) {
    await tab.goto(origin)
    await tab.getByRole('button', { name: 'Notifications', exact: true }).waitFor()
    await tab.evaluate(async () => {
      await navigator.serviceWorker.ready
      window.pings = 0
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (Math.abs(this.buffer.duration - .85) < .001) window.pings++
        return start.apply(this, args)
      }
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.hasFocus = () => false
    })
    await tab.keyboard.press('Shift')
  }
  const worker = context.serviceWorkers()[0]
  await worker.evaluate(() => {
    self.registration.showNotification = async (_, options) => { self.silent = options.silent }
  })
  async function push(id) {
    return worker.evaluate(async ({ id, target }) => {
      const data = JSON.stringify({ kind: 'direct', id, target })
      const event = new PushEvent('push', { data })
      let done
      event.waitUntil = promise => { done = promise }
      self.dispatchEvent(event)
      await done
      return self.silent
    }, { id, target: friend.id })
  }
  async function count() {
    const counts = await Promise.all(tabs.map(tab => tab.evaluate(() => window.pings)))
    return counts.reduce((a, b) => a + b)
  }
  assert.equal(await push(requestId), true)
  assert.equal(await count(), 1)
  assert.equal(await push(requestId), true)
  assert.equal(await count(), 1)
  for (const tab of tabs) await tab.evaluate(() => {
    delete document.hidden
    document.hasFocus = () => true
  })
  fixture.notifications = [{ id: requestId, kind: 'direct', target: friend.id, name: 'Aya', count: 1, invites: 0, latestInvite: false }]
  for (const tab of tabs) await tab.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  for (const tab of tabs) await tab.waitForFunction(() => document.title.startsWith('(1)'))
  assert.equal(await count(), 1)
  fixture.notifications[0] = { ...fixture.notifications[0], id: roomId, count: 2 }
  for (const tab of tabs) await tab.waitForFunction(() => document.title.startsWith('(2)'))
  await Promise.all(tabs.map(tab => tab.evaluate(() => navigator.locks.request('shiba.alerts.played', () => {}))))
  assert.equal(await count(), 2)
  assert.equal(await push(roomId), true)
  assert.equal(await count(), 2)
  await tabs[0].evaluate(() => localStorage.setItem('shiba.sound.all', 'off'))
  assert.equal(await push(friend.id), true)
  assert.equal(await count(), 2)
})

for (const mobile of [false, true]) test('A stale watch invite joins the room without entering an ended call on ' + (mobile ? 'phone' : 'desktop'), async t => {
  const { page, button } = await session(t, mobile)
  fixture.room.my_role = 'member'
  fixture.invitations = [{ id: roomId, name: 'Film club', from: 'Aya', code, streaming: false }]
  await page.goto(origin)
  await button('Lounge').click()
  await button('Invites (1)').waitFor()
  await button(mobile ? 'View Invites' : 'Invites (1)').click()
  await page.getByText('From Aya', { exact: true }).waitFor()
  await button('Join room').waitFor()
  fixture.invitations[0].streaming = true
  await button('Join & Watch').waitFor({ timeout: 9000 })
  await button('Join & Watch').click()
  await button('Start Screening').waitFor()
  assert.equal(fixture.joined, true)
  assert.equal(fixture.joinAttempts ?? 0, 0)
  assert.equal(await button('Start Screening').isEnabled(), true)
  assert.equal(await page.getByText('This screening has ended.', { exact: true }).count(), 0)
  await button('Invites').click()
  await page.getByText('No pending invitations').waitFor()
})

for (const mobile of [false, true]) test('Settings mounts without another script request and preserves drafts on ' + (mobile ? 'phone' : 'desktop'), async t => {
  const { page, button } = await session(t, mobile)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const press = mobile ? 'tap' : 'click'
  await page.goto(origin)
  await button('Settings').waitFor()
  const panel = page.locator('.sv-back .rig')
  assert.equal(await panel.count(), 0)
  await page.route('**/*.js', route => route.abort())
  await button('Settings')[press]()
  const wheel = page.locator('.sv-back:not([inert]) .rig-wheel')
  const dial = page.getByLabel('Settings dial')
  await wheel[press]()
  assert.equal(await dial.inputValue(), '2')
  for (const label of ['03 About', '04 System', '02 Account', '01 Appearance']) {
    await button('Dial ' + label)[press]()
    assert.equal(await dial.inputValue(), label[1])
  }
  assert.equal(await dial.inputValue(), '1')
  await dial.press('ArrowRight')
  assert.equal(await dial.inputValue(), '2')
  const name = page.getByRole('textbox', { name: 'Display name' })
  await name.fill('Kei')
  await button('Return to desktop')[press]()
  await page.locator('.sv-back[aria-hidden=true]').waitFor({ state: 'attached' })
  await button('Settings').waitFor()
  assert.equal(await name.count(), 0)
  assert.equal(await button('Return to desktop').count(), 0)
  await button('Settings')[press]()
  await name.waitFor()
  assert.equal(await name.inputValue(), 'Kei')
})

test('Settings cancels preparation without moving and opens on retry', async t => {
  const { page, button } = await session(t)
  await page.goto(origin)
  await page.evaluate(observeShutter)
  await button('Settings').evaluate(button => {
    button.click()
    queueMicrotask(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  })
  await page.locator('.desktop-dock [aria-label="Settings"][aria-pressed="false"]').waitFor()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await page.locator('.sv-back .rig').count(), 0)
  assert.deepEqual(await page.evaluate(() => window.transitions), [])
  const dormant = () => page.locator('.sv-bloom').evaluate(el => getComputedStyle(el).display === 'none')
  assert.ok(await dormant())
  assert.equal(await page.locator('.sv-sparks canvas').count(), 0)
  await button('Settings').click()
  await button('Return to desktop').waitFor()
  assert.deepEqual(await page.evaluate(() => window.transitions), ['sv-shutter', 'sv-front'])
  const beam = await page.evaluate(() => window.beam)
  assert.ok(beam.panel > 0 && beam.panel < beam.width)
  assert.equal(beam.clip, 'clip')
  assert.ok(Math.abs(beam.left - beam.panel) < 1)
  assert.ok(await dormant())
  await button('Return to desktop').click()
  await page.locator('.hibari-console[data-open=false]:not([data-moving]) .sv-shutter:not([inert])').waitFor()
  assert.ok(await dormant())
  assert.deepEqual(await page.evaluate(() => window.bloom), [true, true])
})

for (const mobile of [false, true]) test('wallpaper survives closing the tab on ' + (mobile ? 'phone' : 'desktop'), async t => {
  const { page, button } = await session(t, mobile)
  const context = page.context()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(origin)
  await button('Settings').click()
  await page.getByRole('tab', { name: 'Appearance' }).click()
  await page.getByRole('button', { name: 'Wallpaper' }).click()
  if (mobile) {
    const buffer = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'red' } }).png().toBuffer()
    await page.getByLabel('Wallpaper file').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer })
    await button('Custom').waitFor()
  } else {
    await button('Midnight Express').click()
  }
  await button('FILL').click()
  const selected = await page.locator('.sv-paper').evaluate(node => node.style.backgroundImage)
  assert.ok(selected.includes(mobile ? 'data:image/png' : 'midnight'))
  await page.close()
  const reopened = await context.newPage()
  await reopened.goto(origin)
  await reopened.getByRole('button', { name: 'Settings', exact: true }).waitFor()
  await reopened.waitForFunction(expected => {
    const paper = document.querySelector('.sv-paper')
    return paper && paper.style.backgroundImage === expected && paper.style.backgroundSize === 'contain'
  }, selected, { timeout: 5000 })
})
