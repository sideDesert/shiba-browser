import { checkChatControls } from './chat-controls.mjs'
import { configureImageStore } from '../image-store-fixture.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QRCodeSVG } from 'qrcode.react'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
const host = { id: 'fab5b3bb-6d21-4f59-86b4-33d38c803bc8', display_name: 'Rowan', friend_number: 100001 }
const friend = { id: '019cab19-338a-4bb5-9ce8-55d08e6656a2', display_name: 'Aya' }
const match = { id: '37cd8df0-6282-4ba5-9bf8-c8936f94661c', display_name: 'Mika', friend_number: 100007 }
const requestId = '94318f13-b877-4808-9b41-b36c224628bf'
const roomId = '507da48a-6177-406f-ad92-3ecfcc84e89b'
const roomPath = '/api/chatrooms/' + roomId
const code = 'Tr7_9ysWLqe54P'
let backend
let server
let browser
let origin
let fixture
let previous
let previousBucket

function reset() {
  return {
    room: { id: roomId, name: 'Film club', my_role: 'master', invite_code: code, member_count: 2 },
    members: [{ user: host, role: 'master' }, { user: match, role: 'member' }],
    accepted: false, sent: false, joined: false, messages: [],
  }
}

async function respond(request, response) {
  const url = new URL(request.url, 'http://localhost')
  const path = url.pathname
  const method = request.method
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}
  function json(value, status = 200) {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(value))
  }
  if (request.headers.authorization !== 'Bearer test-session') return json({}, 401)
  if (path === '/api/users/me') return json(host)
  if (path === '/api/users/search') {
    const query = url.searchParams.get('q')
    return json({ users: query === 'Mika' ? [match, { ...match, id: '65ebfef0-a6e4-4071-8b12-9271aec852aa', friend_number: 100008 }]
      : query === '#100007' ? [match] : [] })
  }
  if (path === '/api/friends') return json({ friends: fixture.accepted ? [{ friend }] : [] })
  if (path === '/api/friends/requests') return json({
    received: fixture.accepted ? [] : [{ id: requestId, from_user: friend }],
    sent: fixture.sent ? [{ id: requestId, to_user: match }] : [],
  })
  if (path === '/api/friends/requests/' + requestId + '/accept' && method === 'POST') {
    fixture.accepted = true
    return json({ message: 'accepted' })
  }
  if (path === '/api/friends/requests/' + requestId + '/withdraw' && method === 'POST') {
    fixture.sent = false
    return json({ message: 'withdrawn' })
  }
  if (path === '/api/friends/request' && method === 'POST' && body.to_user_id === match.id) {
    fixture.sent = true
    return json({ id: requestId })
  }
  if (path === '/api/chatrooms') return json({ chatrooms: [fixture.room] })
  if (path === roomPath && method === 'PATCH') fixture.room.name = body.name
  if (path === roomPath) {
    if (fixture.pendingRoom) await fixture.pendingRoom
    return json(fixture.room)
  }
  if (path === roomPath + '/members') return json({ members: fixture.members })
  if (path === roomPath + '/members/' + match.id && method === 'PATCH' && body.role === 'admin') {
    if (fixture.room.my_role !== 'master') return json({}, 403)
    fixture.members.find(member => member.user.id === match.id).role = body.role
    return json({ message: 'role updated' })
  }
  if (path === roomPath + '/members/' + match.id && method === 'DELETE') {
    fixture.members = fixture.members.filter(member => member.user.id !== match.id)
    return json({})
  }
  if (path === roomPath + '/call') return json({ error: 'no_active_call' }, 404)
  if (path === roomPath + '/messages') {
    if (method === 'GET') return json({ messages: fixture.groupMessages ?? [] })
    if (fixture.failSend) return json({ error: 'temporarily_unavailable', message: 'Try again.' }, 409)
    fixture.groupSend = body
    const original = fixture.groupMessages[0]
    const message = { id: crypto.randomUUID(), user_id: host.id, user: host, content: body.content,
      created_at: new Date().toISOString(), mentions: body.mentions,
      reply: { id: original.id, userId: match.id, author: match.display_name, content: original.content } }
    fixture.groupMessages.unshift(message)
    return json(message, 201)
  }
  if (path === '/api/chatrooms/join/' + code && method === 'POST') {
    fixture.joined = true
    return json(fixture.room)
  }
  if (path === '/api/friends/' + friend.id + '/messages') {
    if (method === 'GET') return json(fixture.messages)
    fixture.directSend = body
    const message = { id: 'invite', author: host.display_name, userId: host.id, createdAt: new Date().toISOString(), content: body.content }
    fixture.messages.push(message)
    return json(message, 201)
  }
  return json({}, 404)
}

before(async () => {
  previousBucket = process.env.SHIBA_IMAGE_BUCKET
  delete process.env.SHIBA_IMAGE_BUCKET
  backend = createServer((request, response) => void respond(request, response))
  backend.listen(0, '127.0.0.1')
  await once(backend, 'listening')
  previous = process.env.SHIBA_API_URL
  process.env.SHIBA_API_URL = 'http://127.0.0.1:' + backend.address().port
  server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch()
})

after(async () => {
  if (previousBucket !== undefined) process.env.SHIBA_IMAGE_BUCKET = previousBucket
  if (browser) await browser.close()
  if (server) await server.close()
  if (backend) backend.close()
  if (previous === undefined) delete process.env.SHIBA_API_URL
  else process.env.SHIBA_API_URL = previous
})

for (const width of [1320, 390]) {
  test('Friends, group management and a QR invitation at ' + width + 'px', async t => {
    fixture = reset()
    const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: width === 390 })
    page.setDefaultTimeout(7000)
    t.after(() => page.close())
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const cookie = { name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }
    await page.context().addCookies([cookie])
    await page.goto(origin)
    await page.getByRole('button', { name: '1 friend request' }).click()
    const friends = page.getByRole('region', { name: 'Friends window' })
    await friends.getByRole('button', { name: 'Accept request from Aya' }).click()
    await page.getByRole('button', { name: '1 friend request' }).waitFor({ state: 'detached' })
    await friends.getByRole('button', { name: 'Friends', exact: true }).click()
    const search = friends.getByRole('searchbox', { name: 'Find a friend' })
    const copyUserId = friends.getByRole('button', { name: 'Copy User ID #100001' })
    await copyUserId.waitFor()
    assert.equal(await copyUserId.getAttribute('data-variant'), 'ghost')
    assert.equal(await copyUserId.textContent(), '')
    await friends.getByText('Your ID', { exact: true }).waitFor()
    const headingBox = await friends.getByRole('heading', { name: 'Friends', exact: true, level: 2 }).boundingBox()
    const idBox = await friends.getByText('#100001', { exact: true }).boundingBox()
    const copyBox = await copyUserId.boundingBox()
    assert.ok(idBox.x > headingBox.x + headingBox.width)
    assert.ok(copyBox.x > idBox.x + idBox.width)
    assert.ok(Math.abs(copyBox.y + copyBox.height / 2 - headingBox.y - headingBox.height / 2) < 2)
    await search.fill('Mika')
    await friends.getByRole('button', { name: 'Send friend request to Mika #100008' }).waitFor()
    await search.fill('#100007')
    const add = friends.getByRole('button', { name: 'Send friend request to Mika #100007' })
    await friends.getByRole('button', { name: 'Send friend request to Mika #100008' }).waitFor({ state: 'detached' })
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    await copyUserId.press('Enter')
    await friends.getByText('User ID copied.', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '#100001')
    await add.waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-friends-' + width + '.png' })
    await add.click()
    await friends.getByText('Request sent to Mika #100007.').waitFor()
    assert.equal(fixture.sent, true)
    await friends.getByRole('button', { name: 'Requests', exact: true }).click()
    await friends.getByRole('button', { name: 'Withdraw request to Mika #100007' }).click()
    await friends.getByText('No sent requests.').waitFor()
    assert.equal(fixture.sent, false)
    await friends.getByRole('button', { name: 'Close Friends' }).click()

    const rooms = page.getByRole('region', { name: 'Rooms window' })
    await rooms.getByRole('button', { name: 'Open Film club' }).click()
    await rooms.getByRole('button', { name: 'Open chat' }).click()
    const chat = page.getByRole('region', { name: 'Chat window' })
    const trigger = chat.getByRole('button', { name: 'Open group settings for Film club' })
    await checkChatControls(chat, trigger)
    await trigger.press('Enter')
    const settings = chat.getByRole('dialog', { name: 'Group settings' })
    await settings.getByText('Owner', { exact: true }).waitFor()
    const ownerRow = settings.getByRole('listitem').filter({ hasText: 'Rowan' })
    const memberRow = settings.getByRole('listitem').filter({ hasText: 'Mika' })
    await ownerRow.getByText('Can host', { exact: true }).waitFor()
    assert.equal(await memberRow.getByText('Can host', { exact: true }).count(), 0)
    assert.equal(await settings.getByLabel('Group photo').count(), 0)
    const frame = await chat.locator('.chat-inbox').boundingBox()
    const panel = await settings.boundingBox()
    assert.ok(Math.abs((frame.x + frame.width / 2) - (panel.x + panel.width / 2)) < 2)
    assert.ok(Math.abs((frame.y + frame.height / 2) - (panel.y + panel.height / 2)) < 2)
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await settings.screenshot({ path: '/tmp/shiba-live-settings-' + width + '.png' })
    await settings.getByRole('button', { name: 'Chat background' }).click()
    await settings.getByRole('button', { name: 'Harbor', exact: true }).click()
    await settings.getByLabel('Choose photo').setInputFiles('public/assets/wallpapers/harbor-light.webp')
    await settings.getByRole('button', { name: 'My photo', pressed: true }).waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await settings.screenshot({ path: '/tmp/shiba-live-wallpaper-' + width + '.png' })
    await settings.getByRole('button', { name: 'Back to group settings' }).click()
    await settings.getByRole('textbox', { name: 'Group name' }).fill('Friday films')
    await settings.getByRole('button', { name: 'Save', exact: true }).click()
    await settings.getByText('Group name saved.').waitFor()
    await memberRow.getByRole('button', { name: 'Make admin: Mika' }).click()
    await memberRow.getByText('Admin', { exact: true }).waitFor()
    await memberRow.getByText('Can host', { exact: true }).waitFor()
    assert.equal(fixture.members.find(member => member.user.id === match.id).role, 'admin')
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await settings.screenshot({ path: '/tmp/shiba-hosts-' + width + '.png' })
    await settings.getByRole('button', { name: 'Remove Mika' }).click()
    await settings.getByRole('button', { name: 'Confirm removal' }).click()
    await settings.getByText('Member removed.').waitFor()
    assert.deepEqual(fixture.members.map(member => member.user.id), [host.id])
    await settings.getByRole('button', { name: 'Invite friends' }).click()
    const inviteSearch = settings.getByRole('searchbox', { name: 'Search friends' })
    await inviteSearch.fill('Nobody')
    await inviteSearch.press('Tab')
    await page.keyboard.press('Enter')
    assert.equal(await inviteSearch.inputValue(), '')
    assert.equal(await inviteSearch.evaluate(field => field === document.activeElement), true)
    await inviteSearch.fill('Aya')
    await settings.getByRole('button', { name: 'Send invite' }).click()
    await settings.getByText('Invitation sent to Aya.').waitFor()
    const invite = origin + '/join/' + code
    assert.equal(fixture.messages[0].content, invite)
    const reference = renderToStaticMarkup(createElement(QRCodeSVG, { value: invite, size: 144, marginSize: 4 }))
    const qr = settings.locator('figure svg')
    assert.equal(await qr.evaluate((element, markup) => {
      const expected = new DOMParser().parseFromString(markup, 'image/svg+xml')
      return element.querySelector('path:last-of-type').getAttribute('d') === expected.querySelector('path:last-of-type').getAttribute('d')
    }, reference), true)
    await qr.scrollIntoViewIfNeeded()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-room-qr-' + width + '.png' })

    await settings.getByRole('button', { name: 'Back to group settings' }).click()
    await settings.getByRole('button', { name: 'Back to chat' }).click()
    await chat.getByRole('heading', { name: 'Friday films' }).waitFor()
    assert.ok(await chat.locator('.room-chat-thread').evaluate(node => getComputedStyle(node).backgroundImage.includes('data:image/webp;')))
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await chat.screenshot({ path: '/tmp/shiba-live-applied-' + width + '.png' })
    const back = chat.getByRole('button', { name: 'Back to conversations' })
    if (await back.isVisible()) await back.click()
    await chat.getByRole('button', { name: 'Aya', exact: true }).click()
    const invitation = chat.getByRole('link', { name: 'Open room invitation' })
    await invitation.waitFor()
    assert.equal(await invitation.getAttribute('href'), '/join/' + code)
    await page.context().clearCookies()
    await invitation.click()
    await page.waitForURL(url => url.pathname === '/login')
    assert.equal(await page.locator('form[action="/auth/google"] input[name=next]').inputValue(), '/join/' + code)
    await page.context().addCookies([cookie])
    await page.reload()
    await page.waitForURL(invite)
    assert.equal(fixture.joined, false)
    await page.getByRole('button', { name: 'Join room' }).click()
    await page.waitForURL(url => url.pathname === '/rooms/' + roomId)
    assert.equal(fixture.joined, true)
    assert.deepEqual(errors, [])
  })
}

test('a failed chat portrait shows the same initials in the list and message, then recovers', async t => {
  fixture = reset()
  fixture.accepted = true
  const portrait = 'https://images.example.test/aya.png'
  const message = { id: 'portrait-test', author: friend.display_name, userId: friend.id,
    content: 'Hello', createdAt: '2026-01-01T00:00:00Z', portrait }
  fixture.messages.push(message)
  const page = await browser.newPage({ viewport: { width: 1320, height: 840 } })
  t.after(() => page.close())
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.route(portrait, route => route.fulfill({ status: 404, body: '' }))
  await page.goto(origin)
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  const entry = page.getByRole('button', { name: friend.display_name, exact: true })
  assert.equal(await entry.locator('[data-slot="avatar-fallback"]').innerText(), 'AY')
  await entry.click()
  const avatar = page.locator('.room-chat-entry [data-slot="avatar"]')
  await avatar.locator('[data-slot="avatar-fallback"][data-loading-status="error"]').waitFor()
  assert.equal(await avatar.innerText(), 'AY')
  const updatedPortrait = 'https://images.example.test/updated.png'
  await page.route(updatedPortrait, route => route.fulfill({ contentType: 'image/png', body: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhAAAAABJRU5ErkJggg==', 'base64') }))
  message.portrait = updatedPortrait
  await avatar.locator('img[data-loading-status="loaded"]').waitFor({ timeout: 15000 })
  assert.equal(await avatar.locator('[data-slot="avatar-fallback"]').isVisible(), false)
})

test('finishing a group edit after switching conversations keeps the direct chat open', async t => {
  fixture = reset()
  fixture.accepted = true
  const page = await browser.newPage({ viewport: { width: 1320, height: 840 } })
  t.after(() => page.close())
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin)
  const rooms = page.getByRole('region', { name: 'Rooms window' })
  await rooms.getByRole('button', { name: 'Open Film club' }).click()
  await rooms.getByRole('button', { name: 'Group settings', exact: true }).click()
  const chat = page.getByRole('region', { name: 'Chat window' })
  const settings = chat.getByRole('dialog', { name: 'Group settings' })
  await settings.getByRole('textbox', { name: 'Group name' }).fill('Movie night')
  const pendingRequest = new Promise(resolve => page.route('**/api/rooms?action=update-room&**', resolve))
  await settings.getByRole('button', { name: 'Save', exact: true }).click()
  const route = await pendingRequest
  await page.keyboard.press('Escape')
  await chat.getByRole('button', { name: 'Aya', exact: true }).click()
  await route.continue()
  await chat.getByRole('button', { name: 'Movie night', exact: true }).waitFor()
  assert.ok(await chat.getByRole('heading', { name: 'Aya', exact: true }).isVisible())
})

for (const configured of [false, true]) {
  test('account and group file pickers follow storage configuration: ' + configured, async t => {
    fixture = reset()
    if (configured) configureImageStore(t)
    const page = await browser.newPage({ viewport: { width: 1320, height: 840 } })
    t.after(() => page.close())
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
    await page.goto(origin)
    await page.getByRole('button', { name: 'Open Settings', exact: true }).click()
    const account = page.getByRole('region', { name: 'Settings window' })
    await account.getByRole('button', { name: 'Account', exact: true }).click()
    await account.getByRole('textbox', { name: 'Profile picture URL' }).waitFor()
    assert.equal(await account.getByLabel('Upload profile picture').count(), Number(configured))
    await account.getByRole('button', { name: 'Close Settings' }).click()
    const rooms = page.getByRole('region', { name: 'Rooms window' })
    await rooms.getByRole('button', { name: 'Open Film club' }).click()
    await rooms.getByRole('button', { name: 'Group settings', exact: true }).click()
    const group = page.getByRole('dialog', { name: 'Group settings' })
    await group.getByRole('textbox', { name: 'Group name' }).waitFor()
    assert.equal(await group.getByLabel('Group photo').count(), Number(configured))
    await group.getByRole('button', { name: 'Chat background' }).click()
    await group.getByLabel('Choose photo').waitFor({ state: 'attached' })
  })
}

test('delayed reads use skeletons and retain controls, and a failed invite list can be retried', async t => {
  fixture = reset()
  fixture.accepted = true
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true })
  page.setDefaultTimeout(7000)
  t.after(() => page.close())
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  let releaseRooms
  const roomsGate = new Promise(resolve => { releaseRooms = resolve })
  await page.route(url => url.pathname === '/api/rooms' && url.searchParams.get('action') === 'rooms', async route => {
    await roomsGate
    await route.continue()
  }, { times: 1 })
  await page.goto(origin)
  const rooms = page.getByRole('region', { name: 'Rooms window' })
  const skeleton = rooms.locator('.shiba-skeleton-art')
  await skeleton.waitFor({ state: 'attached' })
  assert.deepEqual(await skeleton.evaluate(element => {
    const animation = element.getAnimations()[0]
    animation.pause()
    animation.currentTime = 179
    const earlyVisibility = getComputedStyle(element).visibility
    animation.currentTime = 181
    return [getComputedStyle(element).animationName, earlyVisibility, getComputedStyle(element).visibility]
  }), ['shiba-skeleton-reveal', 'hidden', 'visible'])
  assert.equal(await skeleton.locator('.shiba-skeleton-block').first().evaluate(element =>
    getComputedStyle(element).backgroundColor), 'rgb(232, 223, 237)')
  if (process.env.SHIBA_LOADING_SCREENSHOTS) await page.screenshot({ path: '/private/tmp/shiba-loading-rooms-phone.png' })
  await rooms.getByRole('searchbox', { name: 'Find a room' }).fill('Film')
  assert.equal(await rooms.getByText('No matching rooms.').count(), 0)
  releaseRooms()
  let finishMembers
  const memberGate = new Promise(resolve => { finishMembers = resolve })
  await page.route(url => url.searchParams.get('action') === 'members', async route => {
    await memberGate
    await route.continue()
  }, { times: 1 })
  await rooms.getByRole('button', { name: 'Open Film club' }).click()
  await rooms.locator('.shiba-skeleton-art').waitFor()
  assert.ok(await rooms.getByRole('heading', { name: 'Members' }).isVisible())
  finishMembers()
  await rooms.getByText('Rowan', { exact: true }).waitFor()

  let rejectFriends = true
  await page.route(url => url.pathname === '/api/friends' && !url.search, async route => {
    if (rejectFriends) {
      rejectFriends = false
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
    } else await route.continue()
  })
  await rooms.getByRole('button', { name: 'Invite a friend', exact: true }).click()
  await rooms.getByRole('alert').getByText('Couldn’t load friends.').waitFor()
  await rooms.getByRole('button', { name: 'Retry', exact: true }).click()
  await rooms.getByRole('button', { name: 'Send invite', exact: true }).waitFor()
})

test('pending chat, people, profile and screening reads preserve their surrounding UI', async t => {
  fixture = reset()
  fixture.accepted = true
  const page = await browser.newPage({ viewport: { width: 1320, height: 900 }, colorScheme: 'dark' })
  page.setDefaultTimeout(7000)
  t.after(() => page.close())
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  const requested = (action, path = '/api/rooms') => url => url.pathname === path && url.searchParams.get('action') === action
  async function pause(match) {
    let release
    const gate = new Promise(resolve => { release = resolve })
    const handler = async route => { await gate; await route.continue() }
    await page.route(match, handler, { times: 1 })
    return release
  }
  const open = name => page.getByRole('button', { name: 'Open ' + name, exact: true }).click()
  const app = name => page.getByRole('region', { name: name + ' window' })
  const screenshot = async name => {
    if (process.env.SHIBA_LOADING_SCREENSHOTS) await page.screenshot({ path: '/private/tmp/shiba-loading-' + name + '.png' })
  }
  await page.goto(origin)
  await app('Rooms').getByRole('button', { name: 'Open Film club' }).waitFor()

  const finishSearch = await pause(url => url.pathname === '/api/friends' && url.searchParams.get('q') === 'Mika')
  await open('Friends')
  const friendSearch = app('Friends').getByRole('searchbox', { name: 'Find a friend' })
  await friendSearch.fill('Mika')
  await app('Friends').locator('.shiba-skeleton-art').waitFor()
  assert.equal(await app('Friends').getByText('No matches.').count(), 0)
  finishSearch()
  await app('Friends').getByRole('button', { name: 'Send friend request to Mika #100007' }).waitFor()
  assert.equal(await friendSearch.inputValue(), 'Mika')
  await app('Friends').getByRole('button', { name: 'Close Friends' }).click()

  const finishHistory = await pause(requested('direct-history'))
  await open('Chat')
  const conversation = app('Chat').getByRole('button', { name: 'Aya', exact: true })
  await conversation.click()
  await app('Chat').locator('.room-chat-thread .shiba-skeleton-art').waitFor()
  assert.equal(await conversation.getAttribute('aria-pressed'), 'true')
  const selectedFill = await conversation.evaluate(element => getComputedStyle(element).backgroundColor)
  assert.equal(await app('Chat').locator('.room-chat-thread .shiba-skeleton-block').first().evaluate(element =>
    getComputedStyle(element).backgroundColor), selectedFill)
  await app('Chat').getByRole('textbox', { name: 'Message' }).fill('Draft survives loading')
  assert.equal(await app('Chat').getByText('No messages yet. Say hello.').count(), 0)
  await screenshot('history')
  await finishHistory()
  await app('Chat').getByText('No messages yet. Say hello.').waitFor()
  assert.equal(await app('Chat').getByRole('textbox', { name: 'Message' }).inputValue(), 'Draft survives loading')

  const finishProfile = await pause(requested(null, '/api/profile'))
  await open('Settings')
  await app('Settings').getByRole('button', { name: 'Account' }).click()
  await app('Settings').locator('.shiba-skeleton-art').waitFor()
  assert.ok(await app('Settings').getByRole('button', { name: 'Sign out' }).isVisible())
  await finishProfile()
  await app('Settings').getByRole('textbox', { name: 'Display name' }).waitFor()

  const finishDirectory = await pause(requested('rooms'))
  await open('Cinema')
  await app('Cinema').locator('.shiba-skeleton-art').waitFor()
  assert.ok(await app('Cinema').getByRole('searchbox', { name: 'Search your rooms' }).isVisible())
  await screenshot('cinema')
  await finishDirectory()
  const finishPeople = await pause(requested('cinema-people'))
  await app('Cinema').getByRole('button', { name: 'People in Film club' }).click()
  await app('Cinema').locator('.cinema-people-list .shiba-skeleton-art').waitFor()
  await finishPeople()
  const people = app('Cinema').getByRole('heading', { name: 'Room members' })
  await people.waitFor()
  await page.keyboard.press('Escape')

  const finishAdmission = await pause(requested('start-call'))
  let finishRoom
  fixture.pendingRoom = new Promise(resolve => { finishRoom = resolve })
  await app('Cinema').getByRole('button', { name: 'Start screening in Film club' }).click()
  await app('Cinema').getByRole('status').getByText('Opening screening…').waitFor()
  await app('Cinema').locator('.shiba-skeleton-art').waitFor()
  await screenshot('opening')
  finishRoom()
  await app('Cinema').getByRole('region', { name: 'Browser stream' }).waitFor()
  await app('Cinema').getByRole('status').getByText('Opening screening…').waitFor({ state: 'detached' })
  await app('Cinema').getByRole('status').getByText('Connecting to LiveKit…').waitFor()
  finishAdmission()
  await app('Cinema').locator('.screening-error').waitFor()
})

test('the Google handoff shows pending feedback and resets on page restore', async t => {
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  t.after(() => page.close())
  await page.goto(origin + '/login')
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => window.addEventListener('submit', event => event.preventDefault(), { once: true }))
  assert.equal(await page.locator('form').getAttribute('action'), '/auth/google')
  const original = page.getByRole('button', { name: 'Continue with Google' })
  await original.click()
  const pending = page.getByRole('button', { name: 'Connecting to Google…' })
  await pending.waitFor()
  assert.equal(await pending.isDisabled(), true)
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await original.waitFor()
  assert.equal(await original.isEnabled(), true)
})

for (const width of [1320, 390]) {
  test('Chat replies, mentions, actions and drafts at ' + width, async t => {
    const parent = { id: crypto.randomUUID(), user_id: match.id, user: match, content: 'What time?', created_at: '2026-01-01T00:00:00Z' }
    fixture = { ...reset(), accepted: true, groupMessages: [parent],
      messages: [{ id: crypto.randomUUID(), userId: friend.id, author: 'Aya', content: 'Tonight?', createdAt: parent.created_at }] }
    const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: width === 390 })
    page.setDefaultTimeout(4500)
    t.after(() => page.close())
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
    await page.goto(origin)
    await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
    const chat = page.getByRole('region', { name: 'Chat window' })
    const button = name => chat.getByRole('button', { name, exact: true })
    const back = async () => {
      if (await button('Back to conversations').isVisible()) await button('Back to conversations').click()
    }
    const box = chat.getByRole('textbox', { name: 'Message' })
    await button('Film club').click()
    const bubble = chat.locator('.shiba-message-body').first()
    if (width === 390) {
      const touch = await page.context().newCDPSession(page)
      const bounds = await bubble.boundingBox()
      const point = { x: bounds.x + 12, y: bounds.y + 12 }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
      await page.waitForTimeout(550)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else await bubble.click({ button: 'right' })
    const reply = page.getByRole('menuitem', { name: 'Reply' })
    await reply.waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-action-' + width + '.png' })
    await reply.click()
    const cancel = button('Cancel reply')
    await cancel.hover()
    const cancelBounds = await cancel.boundingBox()
    const sendBounds = await button('Send message').boundingBox()
    assert.ok(cancelBounds.width >= 44 && cancelBounds.height >= 44)
    assert.ok(Math.abs(cancelBounds.x + cancelBounds.width / 2 - sendBounds.x - sendBounds.width / 2) <= 2)
    assert.equal(await cancel.evaluate(node => getComputedStyle(node).backgroundClip), 'padding-box')
    await box.focus()
    await box.fill('🍿 @Mi')
    await chat.getByRole('option', { name: 'Mika' }).waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await chat.screenshot({ path: '/tmp/shiba-mention-' + width + '.png' })
    if (width === 390) await chat.getByRole('option', { name: 'Mika' }).tap()
    else await box.press('Enter')
    assert.equal(await box.inputValue(), '🍿 @Mika ')
    await back()
    await button('Aya').click()
    await button('Reply to Aya').click()
    await box.fill('Yes')
    await back()
    await button('Film club').click()
    assert.equal(await box.inputValue(), '🍿 @Mika ')
    fixture.failSend = true
    await box.press('Enter')
    await chat.getByText('Try again.', { exact: true }).waitFor()
    assert.equal(await box.inputValue(), '🍿 @Mika ')
    await button('Cancel reply').waitFor()
    fixture.failSend = false
    await box.press('Enter')
    await chat.locator('.quoted-message').waitFor()
    assert.equal(fixture.groupSend.replyToId, parent.id)
    assert.deepEqual(fixture.groupSend.mentions, [{ userId: match.id, name: 'Mika', start: 3 }])
    assert.equal(await chat.locator('mark').innerText(), '@Mika')
    const own = chat.locator('.room-chat-entry[data-own]').last()
    const arrow = await own.locator('.message-reply').boundingBox()
    const body = await own.locator('.shiba-message-body').boundingBox()
    assert.ok(Math.abs(body.x - arrow.x - arrow.width) < 9)
    if (width === 390) assert.ok(arrow.width >= 44 && arrow.height >= 44)
    await chat.locator('.quoted-message').click()
    await chat.locator('[data-highlight]').waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await chat.screenshot({ path: '/tmp/shiba-sent-' + width + '.png' })
    await back()
    await button('Aya').click()
    assert.equal(await box.inputValue(), 'Yes')
    await button('Send message').click()
    await chat.getByText('Yes', { exact: true }).waitFor()
    assert.equal(fixture.directSend.replyToId, fixture.messages[0].id)
  })
}

test('mobile chat keeps the composer and reading position when the viewport shrinks', async t => {
  fixture = { ...reset(), accepted: true, messages: Array.from({ length: 45 }, (_, i) => ({
    id: crypto.randomUUID(), author: 'Aya', userId: friend.id, content: 'Message ' + i,
    createdAt: new Date(1700000000000 + i * 1000).toISOString(),
  })) }
  const page = await browser.newPage({ viewport: { width: 390, height: 840 }, hasTouch: true })
  page.setDefaultTimeout(4000)
  t.after(() => page.close())
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin)
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  await page.getByRole('button', { name: 'Aya', exact: true }).click()
  const log = page.getByRole('log', { name: 'Room messages' })
  await log.getByText('Message 44').waitFor()
  const box = page.getByRole('textbox', { name: 'Message', exact: true })
  await box.focus()
  await page.setViewportSize({ width: 390, height: 460 })
  await page.waitForFunction(() => {
    const log = document.querySelector('.room-chat-scroll')
    return log.clientHeight < 320 && log.scrollHeight - log.scrollTop - log.clientHeight < 3
  }, null, { timeout: 3000 })
  const field = await box.boundingBox()
  assert.ok(field.y + field.height <= 460)
  await log.evaluate(node => { node.scrollTop = 200 })
  await page.waitForFunction(() => document.querySelector('.room-chat-scroll').scrollTop === 200)
  await page.setViewportSize({ width: 390, height: 840 })
  await page.waitForFunction(() => document.querySelector('.room-chat-scroll').clientHeight > 400)
  assert.equal(await log.evaluate(node => node.scrollTop), 200)
})

test('chat follows a panned mobile keyboard and restores the workspace on dismissal', async t => {
  fixture = { ...reset(), accepted: true }
  const page = await browser.newPage({ viewport: { width: 402, height: 874 }, hasTouch: true, isMobile: true, colorScheme: 'dark' })
  t.after(() => page.close())
  page.setDefaultTimeout(4500)
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin)
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  await page.getByRole('button', { name: 'Aya', exact: true }).click()
  const box = page.getByRole('textbox', { name: 'Message', exact: true })
  const send = page.getByRole('button', { name: 'Send message', exact: true })
  const grip = page.locator('[data-app="chat"] [data-resize-handle="se"]')
  await box.tap()
  await box.fill('Testing the keyboard')
  const target = await send.boundingBox()
  const handle = await grip.isVisible() ? await grip.boundingBox() : null
  if (handle) assert.ok(target.x + target.width <= handle.x || target.y + target.height <= handle.y)
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { configurable: true, value: 390 })
    visualViewport.dispatchEvent(new Event('resize'))
    Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 318 })
    visualViewport.dispatchEvent(new Event('scroll'))
  })
  await page.waitForFunction(() => document.querySelector('.desk-shell').getBoundingClientRect().top === 318)
  const field = await box.boundingBox()
  const header = await page.locator('.chat-inbox-header').boundingBox()
  assert.ok(header.y >= 318 && header.y < 330)
  assert.ok(field.y + field.height <= 708 && field.y > 620)
  assert.ok(await box.evaluate(node => node === document.activeElement))
  if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/chat-ux/' + browser.browserType().name() + '-keyboard.png', clip: { x: 0, y: 318, width: 402, height: 390 } })
  await page.evaluate(() => {
    delete visualViewport.offsetTop
    delete visualViewport.height
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await page.waitForFunction(() => document.querySelector('.desk-shell').getBoundingClientRect().top === 0)
  assert.equal(await box.inputValue(), 'Testing the keyboard')
  assert.ok((await box.boundingBox()).y > 708)
})

for (const width of [320, 632, 1320]) {
  test('Conversation search and filters fit at ' + width, async t => {
    fixture = { ...reset(), accepted: true }
    const page = await browser.newPage({ viewport: { width, height: 760 }, hasTouch: width === 320 })
    t.after(() => page.close())
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
    await page.goto(origin)
    await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
    const toolbar = page.locator('.chat-inbox-toolbar')
    const field = page.getByLabel('Search conversations')
    const matchesBorder = input => input.evaluate(node => {
      const border = getComputedStyle(node.parentElement).borderTopColor
      const placeholder = getComputedStyle(node, '::placeholder')
      return placeholder.color === border && placeholder.opacity === '1'
    })
    await field.waitFor()
    await page.emulateMedia({ colorScheme: width === 632 ? 'light' : 'dark' })
    assert.ok(await matchesBorder(field))
    await toolbar.locator('.shiba-search').click({ position: { x: 14, y: 15 } })
    assert.ok(await field.evaluate(node => node === document.activeElement))
    assert.ok(await matchesBorder(field))
    await field.fill('Aya')
    const clear = page.getByRole('button', { name: 'Clear search' })
    if (width === 320) {
      assert.ok((await clear.boundingBox()).height >= 44)
      assert.ok(await field.evaluate(node => parseFloat(getComputedStyle(node).fontSize) >= 16))
      await clear.tap()
    } else await clear.click()
    assert.equal(await field.inputValue(), '')
    const filters = await toolbar.locator('.shiba-segments').boundingBox()
    const friends = await toolbar.getByRole('button', { name: 'Find friends' }).boundingBox()
    assert.ok(Math.abs(filters.y - friends.y) < 1)
    const groups = toolbar.getByText('Groups', { exact: true })
    if (width === 320) assert.ok((await groups.boundingBox()).height >= 44)
    await groups.click()
    await page.getByRole('button', { name: 'Film club', exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Aya', exact: true }).count(), 0)
    await page.getByRole('button', { name: 'Film club', exact: true }).click()
    const composer = page.getByRole('textbox', { name: 'Message', exact: true })
    await composer.waitFor()
    assert.ok(await matchesBorder(composer))
    await composer.focus()
    assert.ok(await matchesBorder(composer))
  })
}
