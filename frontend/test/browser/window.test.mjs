import { checkBox, checkRadius, checkSendAlignment, checkRoomsReopen, checkToolbarHeights, checkPreviewLayout } from './window-layout.mjs'
import { configureImageStore } from '../image-store-fixture.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { createServer as createViteServer, preview } from 'vite'

let server
let browser
let origin
let devServer
let devOrigin

before(async () => {
  devServer = await createViteServer({ server: { host: '127.0.0.1', port: 0 } })
  await devServer.listen()
  devOrigin = 'http://127.0.0.1:' + devServer.httpServer.address().port
  server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch()
})

after(async () => {
  if (browser) await browser.close()
  if (devServer) await devServer.close()
  if (server) await server.close()
})

test('Rooms reopens from cache, refreshes in place and scrolls inside the desktop', async t => {
  const identity = createServer((request, response) => {
    response.writeHead(request.url === '/api/users/me' ? 200 : 404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ display_name: 'Window tester' }))
  })
  identity.listen(0, '127.0.0.1')
  await once(identity, 'listening')
  const previous = process.env.SHIBA_API_URL
  process.env.SHIBA_API_URL = 'http://127.0.0.1:' + identity.address().port
  t.after(() => {
    if (previous === undefined) delete process.env.SHIBA_API_URL
    else process.env.SHIBA_API_URL = previous
    identity.close()
  })
  const page = await browser.newPage({ viewport: { width: 1320, height: 735 } })
  t.after(() => page.close())
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  const rooms = Array.from({ length: 40 }, (_, i) => ({ id: 'room-' + i, name: 'Room ' + i, inviteCode: 'test', role: 'master' }))
  let roomCount = 4
  await page.route('**/api/rooms?action=rooms', request => request.fulfill({ json: rooms.slice(0, roomCount) }))
  await page.route('**/api/friends?*', request => request.fulfill({ json: { friends: [], received: [], sent: [] } }))
  await page.goto(origin)
  const frame = page.getByRole('region', { name: 'Rooms window' })
  const content = frame.locator('.rooms-app-grid')
  await frame.getByRole('button', { name: 'Open Room 3', exact: true }).waitFor()
  await checkToolbarHeights(frame.locator('.rooms-app-toolbar'))
  assert.ok(await content.evaluate(el => el.scrollHeight <= el.clientHeight + 1), 'four room cards fit on first open')
  const poster = await frame.locator('.rooms-app-card[data-featured] .rooms-app-art').evaluate(el => getComputedStyle(el).backgroundImage)
  assert.ok(poster.includes('harbor-'))
  await checkRoomsReopen(page, frame, rooms)
  roomCount = rooms.length
  await page.setViewportSize({ width: 844, height: 360 })
  await page.reload()
  await frame.getByRole('button', { name: 'Open Room 39' }).waitFor({ state: 'attached' })
  const header = frame.locator('.desk-window-header')
  const initialHeader = await header.boundingBox()
  await content.hover()
  await page.mouse.wheel(0, 800)
  await page.waitForFunction(() => document.querySelector('[data-app="rooms"] .rooms-app-grid').scrollTop > 0)
  assert.deepEqual(await header.boundingBox(), initialHeader)
  await page.evaluate(() => window.scrollTo(0, 800))
  assert.equal(await page.evaluate(() => scrollY), 0)
  assert.equal(await page.evaluate(() => document.scrollingElement.scrollHeight), 360)
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY), 'none')
  assert.equal(await content.evaluate(el => getComputedStyle(el).overscrollBehaviorY), 'contain')
  const menuBar = await page.locator('.desk-topbar').boundingBox()
  assert.equal(menuBar.y, 0)
  assert.equal(menuBar.height, 32)
  assert.equal(await page.locator('.desk-topbar button, .desk-topbar img').count(), 0)
  const clock = await page.locator('.desk-topbar time').boundingBox()
  assert.equal(menuBar.x + menuBar.width - clock.x - clock.width, 10)
  await page.context().clearCookies()
  await page.goto(origin + '/login')
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY), 'auto')
})

test('theme selection and Send use fully rounded corners', async t => {
  const page = await browser.newPage({ viewport: { width: 390, height: 790 } })
  t.after(() => page.close())

  await page.goto(devOrigin + '/playground?component=desktop')
  await page.locator('.desk-topbar time:not(:empty)').waitFor()
  await page.getByRole('button', { name: 'Open Settings', exact: true }).press('Enter')
  const theme = page.getByRole('region', { name: 'Settings window' }).getByRole('radio', { name: 'dark' })
  await theme.waitFor()
  await checkRadius(theme)

  await page.goto(devOrigin + '/playground?component=browser-room')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Show chat' }).click()
  const send = page.locator('.room-chat-send')
  await checkRadius(send)
  await checkSendAlignment(send)
})

test('touch resize indicator sits inside the bottom right corner', async t => {
  const page = await browser.newPage({ viewport: { width: 1194, height: 834 }, hasTouch: true })
  t.after(() => page.close())
  const frame = await openWindow(page, 'window')
  const corner = frame.locator('[data-resize-handle="se"]')
  const offsets = await corner.evaluate(handle => {
    const icon = getComputedStyle(handle, '::after')
    return [
      handle.clientWidth - parseFloat(icon.left) - parseFloat(icon.width),
      handle.clientHeight - parseFloat(icon.top) - parseFloat(icon.height),
    ]
  })
  assert.deepEqual(offsets, [3, 3])
})

async function openWindow(page, component) {
  await page.goto(devOrigin + '/playground?component=' + component)
  await page.waitForLoadState('networkidle')
  return page.getByRole('region', { name: (component === 'desktop' ? 'Rooms' : 'Notes') + ' window' })
}

for (const [width, component] of [[1250, 'desktop'], [390, 'desktop'], [390, 'window']]) {
  test(component + ' isolates movement and each resize handle at ' + width + 'px', async t => {
    const page = await browser.newPage({ viewport: { width, height: 840 } })
    t.after(() => page.close())
    const frame = await openWindow(page, component)
    for (const side of ['move', 'e', 's', 'w', 'n', 'nw', 'ne', 'se', 'sw']) {
      const before = await frame.boundingBox()
      const handle = frame.locator(side === 'move' ? '.window-move' : '[data-resize-handle="' + side + '"]')
      const grip = await handle.boundingBox()
      const x = grip.x + grip.width / 2
      const y = grip.y + grip.height / 2
      const dx = side.includes('e') && side !== 'move' ? -7 : 7
      const dy = side.includes('s') ? -8 : 8
      const moving = side === 'move'
      const expected = {
        x: before.x + (moving || side.includes('w') ? dx : 0),
        y: before.y + (moving || side.includes('n') ? dy : 0),
        width: before.width + (moving ? 0 : side.includes('e') ? dx : side.includes('w') ? -dx : 0),
        height: before.height + (side.includes('s') ? dy : side.includes('n') ? -dy : 0),
      }
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 4 })
      checkBox(await frame.boundingBox(), expected)
      await page.mouse.up()
      checkBox(await frame.boundingBox(), expected)
    }
    const before = await frame.boundingBox()
    const corner = frame.locator('[data-resize-handle="se"]')
    await corner.press('ArrowRight')
    checkBox(await frame.boundingBox(), { ...before, width: before.width + 1 })
    const size = await frame.boundingBox()
    await frame.getByRole('button', { name: 'Maximize', exact: false }).click()
    assert.equal(await corner.count(), 0)
    await frame.getByRole('button', { name: 'Restore', exact: false }).click()
    checkBox(await frame.boundingBox(), size)
    const titlebar = frame.locator('.window-move')
    assert.equal(await titlebar.evaluate(el => getComputedStyle(el).cursor), 'default')
    await titlebar.dblclick()
    assert.equal(await frame.getAttribute('data-zoom'), 'true')
    if (component === 'desktop') checkBox(await frame.boundingBox(), await page.locator('.desk-stage').boundingBox())
    await titlebar.dblclick()
    assert.equal(await frame.getAttribute('data-zoom'), 'false')
    checkBox(await frame.boundingBox(), size)
    if (component === 'desktop') {
      await frame.getByRole('button', { name: 'Minimize Rooms' }).click()
      await page.getByRole('button', { name: 'Open Rooms', exact: true }).click()
      checkBox(await frame.boundingBox(), size)
    }
  })
}

test('touch drags the entire title bar and resizes from the visible corner', async t => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  t.after(() => page.close())
  const frame = await openWindow(page, 'desktop')
  const session = await page.context().newCDPSession(page)
  async function drag(x, y, dx, dy) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const before = await frame.boundingBox()
  await drag(before.x + before.width / 2, before.y + 3, 16, 24)
  const moved = await frame.boundingBox()
  checkBox(moved, { ...before, x: before.x + 16, y: before.y + 24 })
  await drag(moved.x + moved.width - 8, moved.y + moved.height - 8, -30, -36)
  checkBox(await frame.boundingBox(), { ...moved, width: moved.width - 30, height: moved.height - 36 })
})

for (const width of [1250, 390]) {
  test('a maximized window covers the desktop and restores access to shortcuts at ' + width + 'px', async t => {
    const page = await browser.newPage({ viewport: { width, height: 840 } })
    t.after(() => page.close())
    const rooms = await openWindow(page, 'desktop')
    await rooms.getByRole('button', { name: 'Maximize Rooms' }).click()
    const stage = page.locator('.desk-stage')
    checkBox(await rooms.boundingBox(), await stage.boundingBox())
    const shortcuts = page.getByRole('navigation', { name: 'Desktop shortcuts' })
    const icon = await shortcuts.getByRole('button', { name: 'Open Rooms' }).boundingBox()
    assert.ok(await rooms.evaluate((el, { x, y, width, height }) =>
      el.contains(document.elementFromPoint(x + width / 2, y + height / 2)), icon))
    await rooms.locator('.window-move').dblclick()
    assert.equal(await shortcuts.getByRole('button').count(), 5)
    for (const app of ['Chat', 'Cinema', 'Friends', 'Settings', 'Rooms']) {
      const shortcut = shortcuts.getByRole('button', { name: 'Open ' + app, exact: true })
      await shortcut.click({ trial: true })
      await shortcut.press('Enter')
      const frame = page.getByRole('region', { name: app + ' window' })
      assert.equal(await frame.getAttribute('data-focused'), 'true')
      assert.equal(await shortcut.getAttribute('aria-current'), 'true')
    }
    const roomIcon = await shortcuts.getByRole('button', { name: 'Open Rooms' }).boundingBox()
    const cinemaIcon = await shortcuts.getByRole('button', { name: 'Open Cinema' }).boundingBox()
    if (width === 390) assert.equal(roomIcon.y, cinemaIcon.y)
    else assert.equal(roomIcon.x, cinemaIcon.x)
  })
}

test('a live room stays mounted while its Cinema window is minimized and releases the room when it closes', async t => {
  configureImageStore(t)
  const room = {
    id: 'fb909601-c133-4149-9afb-9b41ac491a34', name: 'Film Club', invite_code: 'test-invite', my_role: 'master',
  }
  const second = { ...room, id: '17e38ab4-2878-436a-b624-0c3a7f817f88', name: 'Game Night', screening_viewers: 1 }
  const viewer = { user: { id: 'sample-viewer', display_name: 'Seán' } }
  let admissionRequests = 0
  let filmCallActive = false
  const friendId = '28bd9033-f318-4cca-af48-aba4178d07b9'
  const actorId = '58c2e3f9-501f-4f92-aaf0-5f4a26901fb4'
  const existingAvatar = 'https://example.test/portrait.png'
  let profile = { id: actorId, display_name: 'Window tester', avatar_url: existingAvatar }
  let profilePatch
  const directMessages = []
  const roomMembers = [{ user: { id: actorId, display_name: 'Window tester' } }]
  const api = createServer((req, res) => {
    const bodies = {
      '/api/users/me': profile,
      '/api/friends': { friends: [{ friend: { id: friendId, display_name: 'Jordan' } }] },
      '/api/friends/requests': { sent: [], received: [] },
      '/api/chatrooms': { chatrooms: [room, second] },
      ['/api/chatrooms/' + second.id]: second,
      ['/api/chatrooms/' + second.id + '/invite']: { invite_code: second.invite_code },
      ['/api/chatrooms/' + second.id + '/messages']: { messages: [] },
      ['/api/chatrooms/' + second.id + '/members']: { members: [viewer, { user: { id: 'sample-member', display_name: 'Maya' } }] },
      ['/api/chatrooms/' + second.id + '/call']: { call: { id: 'active-call', participants: [viewer] } },
      ...(filmCallActive && { ['/api/chatrooms/' + room.id + '/call']: { call: { id: 'film-call' } } }),
      ['/api/chatrooms/' + room.id]: room,
      ['/api/chatrooms/' + room.id + '/messages']: { messages: [] },
      ['/api/chatrooms/' + room.id + '/members']: { members: roomMembers },
    }
    if (req.url === '/api/users/me' && req.method === 'PATCH') {
      let raw = ''
      req.on('data', chunk => { raw += chunk })
      req.on('end', () => {
        profilePatch = JSON.parse(raw)
        profile = { ...profile, ...profilePatch }
        res.end(JSON.stringify(profile))
      })
      return
    }
    if (req.url === '/api/chatrooms/' + room.id + '/members' && req.method === 'POST') {
      let raw = ''
      req.on('data', chunk => { raw += chunk })
      req.on('end', () => {
        assert.deepEqual(JSON.parse(raw).friend_ids, [friendId])
        roomMembers.push({ user: { id: friendId, display_name: 'Jordan' } })
        res.end(JSON.stringify({ added: 1 }))
      })
      return
    }
    if (req.url === '/api/chatrooms/' + second.id + '/call/join') {
      admissionRequests++
      res.writeHead(503, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'unavailable' }))
      return
    }
    if (req.url === '/api/friends/' + friendId + '/messages') {
      if (req.method === 'GET') return res.end(JSON.stringify(directMessages))
      let raw = ''
      req.on('data', chunk => { raw += chunk })
      req.on('end', () => {
        const message = { id: 'direct-1', userId: actorId, author: 'Window tester', content: JSON.parse(raw).content, createdAt: new Date().toISOString() }
        directMessages.push(message)
        res.writeHead(201, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(message))
      })
      return
    }
    const body = bodies[req.url]
    res.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body || { error: 'no_active_call' }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const previous = process.env.SHIBA_API_URL
  process.env.SHIBA_API_URL = 'http://127.0.0.1:' + api.address().port
  t.after(() => {
    if (previous === undefined) delete process.env.SHIBA_API_URL
    else process.env.SHIBA_API_URL = previous
    api.close()
  })

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  t.after(() => page.close())
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.addInitScript(() => {
    window.roomSubscriptions = { started: 0, closed: 0 }
    window.EventSource = class {
      constructor() { window.roomSubscriptions.started++ }
      close() { window.roomSubscriptions.closed++ }
    }
  })

  await page.goto(origin)
  const rooms = page.getByRole('region', { name: 'Rooms window' })
  const browserWindow = page.getByRole('region', { name: 'Cinema window' })
  await page.locator('.desk-topbar time:not(:empty)').waitFor()
  await page.getByRole('button', { name: 'Open Settings', exact: true }).click()
  const settings = page.getByRole('region', { name: 'Settings window' })
  await settings.getByRole('button', { name: 'Account', exact: true }).click()
  await settings.getByRole('textbox', { name: 'Display name' }).fill('Cinema tester')
  await settings.getByRole('button', { name: 'Save changes' }).click()
  await settings.getByRole('status').getByText('Profile saved.').waitFor()
  assert.equal(profile.display_name, 'Cinema tester')
  assert.deepEqual(profilePatch, { display_name: 'Cinema tester' })
  assert.equal(profile.avatar_url, existingAvatar)
  const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhAAAAABJRU5ErkJggg==', 'base64')
  const uploadedUrl = 'https://images.example.test/pictures/profile.webp'
  await page.route('**/api/pictures', async route => {
    assert.deepEqual(route.request().postDataBuffer(), picture)
    await route.fulfill({ status: 201, json: { url: uploadedUrl } })
  })
  await settings.getByLabel('Upload profile picture').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: picture })
  await settings.getByRole('button', { name: 'Save changes' }).click()
  await settings.getByRole('status').getByText('Profile saved.').waitFor()
  assert.equal(profile.avatar_url, uploadedUrl)
  await settings.getByRole('button', { name: 'Close Settings', exact: true }).click()
  const searchRooms = rooms.getByRole('searchbox', { name: 'Find a room' })
  await searchRooms.fill('Film')
  await checkToolbarHeights(rooms.locator('.rooms-app-toolbar'))
  await page.getByRole('button', { name: 'Open Cinema', exact: true }).click()
  await browserWindow.getByRole('button', { name: 'Start screening in Film Club' }).click()
  await browserWindow.locator('.desk-window-title').getByText('Film Club').waitFor()
  await browserWindow.getByRole('button', { name: 'Start call' }).waitFor()
  await browserWindow.getByRole('button', { name: 'Show chat' }).click()
  const composer = browserWindow.getByRole('textbox', { name: 'Message' })
  await composer.fill('Still here')
  const streamPane = await browserWindow.locator('.stream-pane').elementHandle()
  assert.equal(new URL(page.url()).searchParams.get('chat'), 'true')
  const subscriptions = () => page.evaluate(() => window.roomSubscriptions)
  assert.deepEqual(await subscriptions(), { started: 1, closed: 0 })

  await browserWindow.getByRole('button', { name: 'Back to Cinema' }).click()
  await browserWindow.getByRole('searchbox', { name: 'Search your rooms' }).waitFor()
  const back = browserWindow.getByRole('button', { name: 'Return to screening' })
  await browserWindow.getByRole('button', { name: 'Start screening in Film Club' }).waitFor()
  assert.equal(await back.count(), 0, 'another active room must not enable return to an idle room')
  const refresh = () => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  room.screening_viewers = 1
  filmCallActive = true
  await refresh()
  await back.waitFor()
  filmCallActive = false
  await refresh()
  await back.waitFor({ state: 'hidden' }) // The directory still advertises a viewer after the call ends.
  filmCallActive = true
  await refresh()
  await back.waitFor()
  room.presence_unavailable = true
  await refresh()
  await back.waitFor({ state: 'hidden' })
  delete room.presence_unavailable
  await refresh()
  await back.waitFor()
  await checkToolbarHeights(browserWindow.locator('.cinema-toolbar'))
  await back.click()
  delete room.screening_viewers
  filmCallActive = false
  await refresh()
  await page.locator('.cinema-directory-main').getByText('No screening').waitFor({ state: 'attached' })
  assert.equal(await composer.inputValue(), 'Still here')
  await browserWindow.getByRole('button', { name: 'Minimize Cinema' }).click()
  await browserWindow.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'Restore Cinema' }).click()
  assert.equal(await composer.inputValue(), 'Still here')
  assert.ok(await browserWindow.locator('.stream-pane').evaluate((node, previous) => node === previous, streamPane))
  assert.equal(await searchRooms.inputValue(), 'Film')
  assert.deepEqual(await subscriptions(), { started: 1, closed: 0 })
  await browserWindow.getByRole('button', { name: 'Close Cinema' }).click()
  await page.waitForURL(origin + '/')
  await page.waitForFunction(() => window.roomSubscriptions.closed === window.roomSubscriptions.started)
  assert.equal(await browserWindow.count(), 0)
  assert.equal(await searchRooms.inputValue(), 'Film')

  await page.getByRole('button', { name: 'Open Cinema', exact: true }).click()
  await browserWindow.getByText('1 watching', { exact: true }).waitFor()
  await browserWindow.getByRole('button', { name: 'People in Game Night' }).click()
  await page.getByRole('region', { name: 'In screening' }).getByText('Seán', { exact: true }).waitFor()
  await page.getByRole('region', { name: 'Room members' }).getByText('Maya', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await browserWindow.getByRole('radiogroup', { name: 'Cinema layout' }).count(), 0)
  const search = browserWindow.getByRole('searchbox', { name: 'Search your rooms' })
  await search.focus()
  await browserWindow.locator('.cinema-roster').waitFor()
  await search.fill('Game')
  await browserWindow.getByRole('region', { name: 'Search results' }).waitFor()
  await browserWindow.getByRole('button', { name: 'Join screening in Game Night' }).click()
  const notifications = page.getByRole('region', { name: 'Notifications' })
  const unavailable = notifications.getByRole('listitem').filter({ has: page.getByText('The room service is unavailable.', { exact: true }) })
  await unavailable.waitFor()
  await unavailable.getByRole('button', { name: 'Dismiss notification' }).click()
  await unavailable.waitFor({ state: 'hidden' })
  assert.equal(admissionRequests, 1)
  await browserWindow.getByRole('button', { name: 'Invite', exact: true }).click()
  const invite = page.getByRole('dialog', { name: 'Invite to Game Night' })
  assert.equal(await invite.getByRole('textbox', { name: 'Screening invite code' }).inputValue(), second.invite_code)
  await invite.getByRole('button', { name: 'Done' }).click()
  await browserWindow.getByRole('button', { name: 'Close Cinema' }).click()
  await page.waitForURL(origin + '/')

  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  const chat = page.getByRole('region', { name: 'Chat window' })
  await checkToolbarHeights(chat.locator('.chat-inbox-filters'))
  await chat.getByRole('button', { name: second.name }).click()
  const groupChat = chat.getByRole('region', { name: second.name + ' group chat' })
  const groupDraft = groupChat.getByRole('textbox', { name: 'Message' })
  await groupDraft.fill('Game draft')
  await groupChat.getByRole('button', { name: 'Join screening' }).click()
  await browserWindow.locator('.desk-window-title').getByText(second.name).waitFor()
  await unavailable.waitFor()
  assert.equal(admissionRequests, 2)
  assert.equal(await groupDraft.inputValue(), 'Game draft')
  await page.getByRole('button', { name: 'Open Rooms', exact: true }).click()
  await rooms.getByRole('button', { name: 'Open ' + room.name, exact: true }).click()
  const detail = rooms.getByRole('region', { name: room.name })
  await detail.getByRole('button', { name: 'Start screening', exact: true }).waitFor()
  await detail.getByRole('button', { name: 'Add friends', exact: true }).click()
  await detail.getByRole('checkbox', { name: 'Jordan' }).check()
  await detail.getByRole('button', { name: 'Add selected' }).click()
  await detail.getByRole('listitem').getByText('Jordan', { exact: true }).waitFor()
  await detail.getByRole('button', { name: 'Open chat' }).click()
  await chat.getByRole('region', { name: room.name + ' group chat' }).getByRole('button', { name: 'Start screening' }).waitFor()
  await page.getByRole('button', { name: 'Open Rooms', exact: true }).click()
  await detail.getByRole('button', { name: 'All rooms' }).click()
  assert.equal(await searchRooms.inputValue(), 'Film')
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()

  await chat.getByRole('radio', { name: 'All', exact: true }).press('ArrowRight')
  assert.equal(await chat.getByRole('radio', { name: 'Direct' }).isChecked(), true)
  await chat.getByRole('button', { name: 'Jordan', exact: true }).click()
  const direct = chat.getByRole('region', { name: 'Jordan conversation' })
  await direct.getByRole('textbox', { name: 'Message' }).fill('Are you joining?')
  await direct.getByRole('button', { name: 'Send message' }).click()
  await direct.getByText('Are you joining?', { exact: true }).waitFor()
  assert.equal(directMessages[0].content, 'Are you joining?')
  await chat.getByRole('button', { name: 'Close Chat' }).click()
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  await chat.getByRole('button', { name: 'Jordan', exact: true }).click()
  await direct.getByText('Are you joining?', { exact: true }).waitFor()

  await page.goto(origin + '/rooms/' + second.id + '?chat=true')
  await browserWindow.locator('.desk-window-title').getByText(second.name).waitFor()
  assert.equal(await composer.isVisible(), true)
  assert.equal(await page.getByRole('navigation', { name: 'Running windows' }).isVisible(), true)

  await t.test('Cinema submits the join once when development StrictMode replays mount effects', async () => {
    const beforeJoin = admissionRequests
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: devOrigin, httpOnly: true }])
    await page.goto(devOrigin)
    await page.getByRole('button', { name: 'Open Game Night', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Open Cinema', exact: true }).click()
    await page.getByRole('button', { name: 'Join screening in Game Night' }).click()
    await browserWindow.locator('.desk-window-title').getByText(second.name).waitFor()
    await unavailable.waitFor({ timeout: 8000 })
    assert.equal(admissionRequests, beforeJoin + 1)
  })
})

test('Chat settings keep keyboard focus inside the window and restore the opener', async t => {
  const page = await browser.newPage({ viewport: { width: 900, height: 800 } })
  t.after(() => page.close())
  await page.goto(devOrigin + '/playground?component=chat')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Film Club', exact: true }).click()
  const settings = page.getByRole('button', { name: 'Group settings', exact: true })
  await settings.click()
  const dialog = page.getByRole('dialog', { name: 'Conversation settings' })
  await dialog.getByRole('button', { name: 'Chat background' }).click()
  const appearance = page.getByRole('dialog', { name: 'Chat appearance' })
  const back = appearance.getByRole('button', { name: 'Back to group settings' })
  await back.focus()
  await page.keyboard.press('Shift+Tab')
  assert.equal(await appearance.getByLabel('Choose photo').evaluate(node => node === document.activeElement), true)
  await page.keyboard.press('Tab')
  assert.equal(await back.evaluate(node => node === document.activeElement), true)
  assert.equal(await appearance.evaluate(node => {
    const frame = node.closest('.chat-concept').getBoundingClientRect()
    const panel = node.getBoundingClientRect()
    return frame.left <= panel.left && frame.right >= panel.right && frame.top <= panel.top && frame.bottom >= panel.bottom
  }), true)
  await page.keyboard.press('Escape')
  await appearance.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.activeElement.getAttribute('aria-label') === 'Group settings')
})

test('Chat and Rooms open Cinema in another window without losing the source app', async t => {
  const page = await browser.newPage({ viewport: { width: 390, height: 790 } })
  t.after(() => page.close())
  const cinema = page.getByRole('region', { name: 'Cinema window' })
  const start = { name: 'Start screening', exact: true }

  await page.goto(devOrigin + '/playground?component=chat')
  await page.waitForLoadState('networkidle')
  const chat = page.getByRole('region', { name: 'Chat window' })
  await chat.getByRole('button', { name: 'Animation Club', exact: true }).click()
  const draft = chat.getByRole('textbox', { name: 'Message', exact: true })
  await draft.fill('I’ll be right back.')
  await chat.getByRole('button', start).click()
  await cinema.locator('.desk-window-title').getByText('Animation Club').waitFor()
  assert.equal(new URL(page.url()).searchParams.get('component'), 'chat')
  await cinema.getByRole('button', { name: 'Close Cinema' }).click()
  assert.equal(await draft.inputValue(), 'I’ll be right back.')

  await page.goto(devOrigin + '/playground?component=rooms&v=3')
  await page.waitForLoadState('networkidle')
  const rooms = page.getByRole('region', { name: 'Rooms window' })
  await checkToolbarHeights(rooms.locator('.rooms-app-toolbar'))
  await rooms.getByRole('button', { name: 'Open Animation Club' }).click()
  await page.getByRole('dialog', { name: 'Animation Club' }).getByRole('button', start).click()
  await cinema.locator('.desk-window-title').getByText('Animation Club').waitFor()
  await cinema.getByRole('button', { name: 'Close Cinema' }).click()
  await rooms.getByRole('button', { name: 'Open Animation Club' }).waitFor()
})

test('invite copy confirms success and resets without resizing', async t => {
  const page = await browser.newPage({ viewport: { width: 390, height: 790 }, permissions: ['clipboard-read', 'clipboard-write'] })
  t.after(() => page.close())
  await page.goto(devOrigin + '/playground?component=rooms&v=3')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Open Film Club' }).click()
  const room = page.getByRole('dialog', { name: 'Film Club' })
  const button = room.getByRole('button', { name: 'Copy code', exact: true })
  const initial = await button.evaluate(node => node.offsetWidth)
  await button.click()
  const copied = room.getByRole('button', { name: 'Copied', exact: true })
  await copied.waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'FILM-CLUB')
  assert.equal(await copied.evaluate(node => node.offsetWidth), initial)
  await button.waitFor({ timeout: 4000 })
  assert.equal(await button.evaluate(node => node.offsetWidth), initial)
})

test('the taskbar restores individual windows and stays visible after the last window closes', async t => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  t.after(() => page.close())
  const rooms = await openWindow(page, 'desktop')
  const tasks = page.getByRole('navigation', { name: 'Running windows' })
  const taskbar = page.locator('.desk-shell > footer')
  const openBounds = await taskbar.boundingBox()
  assert.ok(openBounds)
  const task = name => tasks.getByRole('button', { name, exact: true })
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  await page.getByRole('button', { name: 'Open Rooms', exact: true }).click()
  const chat = page.getByRole('region', { name: 'Chat window' })
  assert.equal(await tasks.getByRole('button').count(), 2)
  await task('Minimize Rooms').click()
  await rooms.waitFor({ state: 'hidden' })
  assert.equal(await task('Restore Rooms').getAttribute('data-minimized'), 'true')
  await task('Minimize Chat').click()
  assert.equal(await page.getByRole('button', { name: 'Restore windows', exact: true }).count(), 0)
  await task('Restore Chat').click()
  await chat.waitFor()
  assert.equal(await rooms.count(), 0)
  await task('Restore Rooms').press('Enter')
  await rooms.waitFor()
  assert.equal(await task('Minimize Rooms').getAttribute('aria-current'), 'true')
  await task('Switch to Chat').click()
  assert.equal(await task('Minimize Chat').getAttribute('aria-current'), 'true')
  assert.equal(await page.getByRole('button', { name: 'Show desktop', exact: true }).count(), 0)
  await chat.getByRole('button', { name: 'Close Chat' }).click()
  await rooms.getByRole('button', { name: 'Close Rooms' }).click()
  assert.equal(await tasks.getByRole('button').count(), 0)
  assert.deepEqual(await taskbar.boundingBox(), openBounds)
})

test('a window can cover the desktop launcher icons', async t => {
  const page = await browser.newPage({ viewport: { width: 1250, height: 840 } })
  t.after(() => page.close())
  const rooms = await openWindow(page, 'desktop')
  const window = await rooms.boundingBox()
  const shortcut = page.getByRole('button', { name: 'Open Rooms', exact: true })
  const icon = await shortcut.boundingBox()
  await page.mouse.move(window.x + window.width / 2, window.y + 15)
  await page.mouse.down()
  await page.mouse.move(window.width / 2, icon.y, { steps: 8 })
  await page.mouse.up()
  const moved = await rooms.boundingBox()
  assert.ok(moved.x <= icon.x && moved.y < icon.y + icon.height)
  assert.equal(await shortcut.evaluate(el => {
    const bounds = el.getBoundingClientRect()
    return Boolean(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2).closest('.desk-window'))
  }), true)
})

for (const [component, marker] of [
  ['desktop', 'Rooms window'], ['browser-room', 'Show chat'], ['window', 'Resize Notes from bottom right'],
]) {
  test(component + ' remains available without signing in', async () => {
    const url = new URL('/playground', devOrigin)
    url.searchParams.set('component', component)
    const response = await fetch(url, { redirect: 'manual' })
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.ok(html.includes(marker))
    assert.ok(!html.includes('class="proto-picker"'))
  })
}

test('Spotlight filters apps and opens the highlighted result from the keyboard', async t => {
  const page = await browser.newPage()
  t.after(() => page.close())
  await page.goto(devOrigin + '/playground?component=desktop-bars&v=3')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Search apps' }).click()
  const search = page.getByRole('dialog', { name: 'Search apps' })
  const input = search.getByRole('combobox', { name: 'Find an app' })
  await input.fill('Settings')
  await input.press('Enter')
  await search.waitFor({ state: 'hidden' })
  await page.getByRole('region', { name: 'Settings window' }).waitFor()
})

test('desktop bar URLs select one valid variant before hydration and default to Menu Bar', async () => {
  const names = ['Menu Bar', 'Taskbar', 'Spotlight']
  for (const version of [...Array.from({ length: 25 }, (_, index) => index - 10), 1.5, 99, '', 'null', 'true', 'broken']) {
    const name = typeof version === 'number' && Number.isInteger(version) ? names[version - 1] ?? names[0] : names[0]
    const url = new URL('/playground?component=desktop-bars', devOrigin)
    url.searchParams.set('v', version)
    let response = await fetch(url, { redirect: 'manual' })
    if (response.status === 307) {
      const location = new URL(response.headers.get('location'), url)
      assert.equal(location.href, devOrigin + '/playground?component=desktop-bars')
      response = await fetch(location, { redirect: 'manual' })
    }
    assert.equal(response.status, 200, 'variant ' + version)
    const html = await response.text()
    const picker = html.split('aria-label="Prototype variants"')[1].split('</nav>')[0]
    const selectedButton = picker.split('<button').find(markup => markup.includes('aria-current="true"'))
    assert.ok(selectedButton && selectedButton.split('</button>')[0].endsWith('>' + name), 'variant ' + version)
    assert.equal(picker.split('aria-current="true"').length, 2)
    assert.ok(html.includes('Rooms window'))
  }
})

test('all room layout variants render directly and unknown prototypes return 404', async () => {
  for (const [index, direction] of ['rail', 'speaker', 'gallery'].entries()) {
    const response = await fetch(devOrigin + '/playground?component=room-layouts&v=' + (index + 1))
    assert.equal(response.status, 200)
    assert.ok((await response.text()).includes('data-direction="' + direction + '"'))
  }
  const missing = await fetch(devOrigin + '/playground?component=missing')
  assert.equal(missing.status, 404)
})

for (const width of [1320, 390]) {
  test('playground windows keep headers outside the scrolling pane at ' + width + 'px', async t => {
    await checkPreviewLayout(t, browser, devOrigin, width)
  })
}
