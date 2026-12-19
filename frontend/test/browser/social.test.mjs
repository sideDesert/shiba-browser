import { checkFriendActions } from './friend-actions.mjs'
import { checkChatControls } from './chat-controls.mjs'
import { checkAppLayout } from './window-layout.mjs'
import { configureImageStore } from '../image-store-fixture.mjs'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QRCodeSVG } from 'qrcode.react'
import { chromium } from 'playwright-core'
import { host, friend, match, requestId, roomId, code, reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

let browser
let origin
let fixture

before(async () => {
  origin = await startSocialPreview(() => fixture)
  browser = await chromium.launch()
})

after(async () => {
  if (browser) await browser.close()
  await stopSocialPreview()
})

for (const colorScheme of ['light', 'dark']) {
  test('Inbox selection survives hover and keyboard focus in ' + colorScheme, async t => {
    fixture = { ...reset(), accepted: true }
    const page = await browser.newPage({ viewport: { width: 1320, height: 840 }, colorScheme })
    page.setDefaultTimeout(7000)
    t.after(() => page.close())
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
    await page.goto(origin)
    await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
    const chat = page.getByRole('region', { name: 'Chat window' })
    const group = chat.getByRole('button', { name: 'Film club', exact: true })
    const direct = chat.getByRole('button', { name: 'Aya', exact: true })
    await group.click()
    await chat.getByRole('region', { name: 'Film club group chat' }).waitFor()
    await page.mouse.move(0, 0)

    const background = row => row.evaluate(element => getComputedStyle(element).backgroundColor)
    const selected = await background(group)
    const unselected = await background(direct)
    assert.notEqual(selected, unselected)
    await group.hover()
    assert.equal(await background(group), selected)
    await direct.hover()
    assert.notEqual(await background(direct), selected)
    assert.notEqual(await background(direct), unselected)

    await page.mouse.move(0, 0)
    await group.focus()
    await page.keyboard.press('Tab')
    assert.equal(await direct.evaluate(element => element.matches(':focus-visible')), true)
    assert.equal(await direct.evaluate(element => getComputedStyle(element).outlineWidth), '2px')
    await page.keyboard.press('Enter')
    await chat.getByRole('region', { name: 'Aya conversation' }).waitFor()
    assert.equal(await direct.getAttribute('aria-pressed'), 'true')
    assert.equal(await group.getAttribute('aria-pressed'), 'false')
    assert.equal(await background(direct), selected)
    assert.equal(await background(group), unselected)
  })
}

for (const width of [1320, 390]) {
  test('Friends, group management and a QR invitation at ' + width + 'px', async t => {
    fixture = reset()
    const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: width === 390,
      colorScheme: width === 1320 ? 'dark' : 'light' })
    page.setDefaultTimeout(7000)
    t.after(() => page.close())
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const cookie = { name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }
    await page.context().addCookies([cookie])
    if (width === 1320) await page.addInitScript(userId => localStorage.setItem('shiba-chat-' + userId + '-background', 'hillside'), host.id)
    await page.goto(origin)
    const friendsShortcut = page.getByRole('button', { name: 'Open Friends', exact: true })
    const friendsIcon = friendsShortcut.locator('svg.solar-users-group-rounded-linear')
    const badge = friendsShortcut.locator('.desk-icon-badge')
    assert.equal(await badge.innerText(), '1')
    assert.equal(await friendsIcon.count(), 1)
    assert.equal(await friendsShortcut.getAttribute('aria-description'), '1 pending friend request')
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.getByRole('navigation', { name: 'Desktop shortcuts' })
      .screenshot({ path: '/tmp/shiba-badge-' + width + '.png' })
    const rooms = page.getByRole('region', { name: 'Rooms window' })
    await page.getByRole('button', { name: 'Open Rooms', exact: true }).click()
    await rooms.getByRole('button', { name: 'Open Film club' }).click()
    const inviteFriend = rooms.getByRole('button', { name: 'Invite a friend', exact: true })
    await inviteFriend.click()
    const notifications = page.getByRole('region', { name: 'Notifications' })
    await notifications.getByText('No friends available to add.').waitFor({ timeout: 2500 })
    assert.equal(await rooms.getByText('No friends available to add.').count(), 0)
    assert.equal(await inviteFriend.getAttribute('aria-expanded'), 'true')
    assert.equal(await rooms.getByRole('textbox', { name: 'Invite code' }).inputValue(), code)
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-invite-toast-' + width + '.png' })
    await notifications.getByRole('button', { name: 'Dismiss notification' }).click()
    await notifications.getByText('No friends available to add.').waitFor({ state: 'hidden' })
    await rooms.getByRole('button', { name: 'All rooms', exact: true }).click()
    await page.getByRole('button', { name: '1 friend request' }).click()
    const friends = page.getByRole('region', { name: 'Friends window' })
    assert.equal(await friendsShortcut.getAttribute('aria-current'), 'true')
    assert.equal(await friendsShortcut.locator('svg.solar-users-group-rounded-linear').count(), 1)
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.getByRole('navigation', { name: 'Desktop shortcuts' })
      .screenshot({ path: '/tmp/shiba-navigation-selected-' + width + '.png' })
    await friends.getByRole('button', { name: 'Accept request from Aya' }).click()
    await notifications.getByText('Friend added', { exact: true }).waitFor()
    await notifications.getByText('Aya', { exact: true }).waitFor()
    await friends.getByText('No incoming requests.').waitFor()
    assert.equal(await friends.getByText('Aya added to friends.').count(), 0)
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-friend-added-' + width + '.png' })
    await page.getByRole('button', { name: '1 friend request' }).waitFor({ state: 'detached' })
    await badge.waitFor({ state: 'detached' })
    assert.equal(await friendsShortcut.getAttribute('aria-description'), null)
    await friends.getByRole(width === 390 ? 'tab' : 'button', { name: 'Friends', exact: true }).click()
    if (width > 660) {
      const text = await friends.getByRole('heading', { name: 'Your friends', exact: true }).evaluate(element => {
        const range = document.createRange()
        range.selectNodeContents(element)
        const box = range.getBoundingClientRect()
        return { left: box.left, right: box.right, y: box.top + box.height / 2 }
      })
      await page.mouse.move(text.left + 1, text.y)
      await page.mouse.down()
      await page.mouse.move(text.right - 1, text.y, { steps: 5 })
      await page.mouse.up()
      assert.equal(await page.evaluate(() => String(getSelection())), '')
      if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await friends.screenshot({ path: '/tmp/shiba-selection-' + width + '.png' })
    }
    const search = friends.getByRole('searchbox', { name: 'Find a friend' })
    const copyUserId = friends.getByRole('button', { name: 'Copy User ID #100001' })
    await copyUserId.waitFor()
    assert.equal(await copyUserId.getAttribute('data-variant'), 'ghost')
    const userIdText = copyUserId.getByText('#100001', { exact: true })
    await userIdText.waitFor()
    await friends.getByText('Your ID', { exact: true }).waitFor()
    const headingBox = await friends.getByRole('heading', { name: 'Friends', exact: true, level: 2 }).boundingBox()
    const idBox = await userIdText.boundingBox()
    const copyBox = await copyUserId.boundingBox()
    assert.ok(idBox.x > headingBox.x + headingBox.width)
    assert.ok(copyBox.x <= idBox.x && copyBox.x + copyBox.width >= idBox.x + idBox.width)
    assert.ok(Math.abs(copyBox.y + copyBox.height / 2 - headingBox.y - headingBox.height / 2) < 2)
    await search.fill('Mika')
    await search.press('ControlOrMeta+a')
    assert.deepEqual(await search.evaluate(input => [input.selectionStart, input.selectionEnd]), [0, 4])
    await friends.getByRole('button', { name: 'Send friend request to Mika #100008' }).waitFor()
    await search.fill('#100007')
    const add = friends.getByRole('button', { name: 'Send friend request to Mika #100007' })
    await friends.getByRole('button', { name: 'Send friend request to Mika #100008' }).waitFor({ state: 'detached' })
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    if (width === 390) await userIdText.click()
    else await copyUserId.press('Enter')
    await friends.getByText('User ID copied.', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '#100001')
    await add.waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-friends-' + width + '.png' })
    await add.click()
    await notifications.getByText('Friend request sent', { exact: true }).waitFor()
    await notifications.getByText('Mika #100007', { exact: true }).waitFor()
    assert.equal(fixture.sent, true)
    await friends.getByRole(width === 390 ? 'tab' : 'button', { name: 'Requests', exact: true }).click()
    await friends.getByRole('button', { name: 'Withdraw request to Mika #100007' }).click()
    await friends.getByText('No sent requests.').waitFor()
    await notifications.getByText('Request withdrawn', { exact: true }).waitFor()
    assert.equal(fixture.sent, false)
    if (width > 660) await friends.getByRole('button', { name: 'Close Friends' }).click()

    await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
    const chat = page.getByRole('region', { name: 'Chat window' })
    const filters = chat.getByRole('radiogroup', { name: 'Conversation type' })
    const findFriends = chat.getByRole('button', { name: 'Find friends' })
    const fullRadius = await filters.evaluate(node => getComputedStyle(node).getPropertyValue('--radius-full').trim())
    for (const control of [filters, findFriends]) {
      assert.equal(await control.evaluate(node => getComputedStyle(node).borderTopLeftRadius), fullRadius)
    }
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await chat.locator('.chat-inbox-toolbar')
      .screenshot({ path: '/tmp/shiba-radii-' + width + '.png' })
    await page.getByRole('button', { name: 'Open Rooms', exact: true }).click()
    await rooms.getByRole('button', { name: 'Open Film club' }).click()
    await rooms.getByRole('button', { name: 'Open chat' }).click()
    const groupHeader = chat.getByRole('button', { name: 'Open group settings for Film club', exact: true })
    await checkChatControls(chat, groupHeader)
    assert.equal(await chat.getByRole('button', { name: 'Group settings', exact: true }).count(), 0)
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await chat.screenshot({ path: '/tmp/shiba-group-header-' + width + '.png' })
    await groupHeader.press('Enter')
    const settings = chat.getByRole('dialog')
    const ownerRow = settings.getByRole('listitem').filter({ hasText: 'Rowan' })
    const memberRow = settings.getByRole('listitem').filter({ hasText: 'Mika' })
    await ownerRow.getByText('Admin', { exact: true }).waitFor()
    assert.equal(await memberRow.getByText('Admin', { exact: true }).count(), 0)
    assert.equal(await settings.getAttribute('aria-labelledby') !== null, true)
    const titlebar = settings.locator('.desk-window-title')
    const closeButton = titlebar.getByRole('button', { name: 'Close chat settings' })
    const titlebarBox = await titlebar.boundingBox()
    const closeBox = await closeButton.boundingBox()
    assert.ok(closeBox.x + closeBox.width / 2 > titlebarBox.x + titlebarBox.width / 2)
    const panelPadding = await settings.locator('.group-settings-body').evaluate(node => getComputedStyle(node).padding)
    assert.equal(panelPadding, '12px')
    assert.equal(await settings.getByLabel('Group photo').count(), 0)
    const frame = await chat.locator('.chat-inbox').boundingBox()
    const panel = await settings.boundingBox()
    assert.ok(Math.abs((frame.x + frame.width / 2) - (panel.x + panel.width / 2)) < 2)
    assert.ok(Math.abs((frame.y + frame.height / 2) - (panel.y + panel.height / 2)) < 2)
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await settings.screenshot({ path: '/tmp/shiba-live-settings-' + width + '.png' })
    await settings.getByRole('button', { name: 'Chat background' }).click()
    await settings.getByRole('heading', { name: 'Chat background', exact: true }).waitFor()
    await settings.getByRole('button', { name: 'Harbor', exact: true }).click()
    await settings.getByLabel('Choose photo').setInputFiles('public/assets/wallpapers/harbor-light.webp')
    await settings.getByRole('button', { name: 'My photo', pressed: true }).waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await settings.screenshot({ path: '/tmp/shiba-live-wallpaper-' + width + '.png' })
    await settings.getByRole('button', { name: 'Back to group settings' }).click()
    const layout = () => settings.locator('.group-settings-overview, .group-appearance, .group-members-heading, .group-settings-footer')
      .evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))
    const initialLayout = await layout()
    await settings.getByRole('button', { name: 'Rename group' }).click()
    await settings.getByRole('textbox', { name: 'Group name' }).fill('Friday films')
    assert.deepEqual(await layout(), initialLayout)
    await settings.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('region', { name: 'Notifications' }).getByText('Group name saved.').waitFor()
    assert.deepEqual(await layout(), initialLayout)
    const more = memberRow.getByRole('button', { name: 'More actions for Mika' })
    await more.click()
    await page.getByRole('menuitem', { name: 'Make admin' }).click()
    await memberRow.getByText('Admin', { exact: true }).waitFor()
    assert.equal(fixture.members.find(member => member.user.id === match.id).role, 'admin')
    await ownerRow.getByText('Admin', { exact: true }).waitFor()
    assert.equal(await settings.getByRole('button', { name: 'Make host' }).count(), 0)
    const leaveGroup = settings.getByRole('button', { name: 'Leave group' })
    assert.ok(await leaveGroup.isEnabled())
    await more.click()
    await page.getByRole('menuitem', { name: 'Dismiss as admin' }).click()
    await memberRow.getByText('Admin', { exact: true }).waitFor({ state: 'detached' })
    assert.ok(await leaveGroup.isDisabled())
    assert.equal(fixture.members.find(member => member.user.id === match.id).role, 'member')
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await settings.screenshot({ path: '/tmp/shiba-hosts-' + width + '.png' })
    await more.click()
    await page.getByRole('menuitem', { name: 'Remove member' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Confirm removal' }).click()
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
    await page.getByRole('region', { name: 'Notifications' }).getByText('Invitation sent', { exact: true }).waitFor()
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
    await closeButton.click()
    await settings.waitFor({ state: 'hidden' })
    const renamedGroupHeader = chat.getByRole('button', { name: 'Open group settings for Friday films', exact: true })
    assert.equal(await renamedGroupHeader.evaluate(node => node === document.activeElement), true)
    await chat.getByRole('heading', { name: 'Friday films' }).waitFor()
    assert.ok(await chat.locator('.room-chat-pane').evaluate(node => getComputedStyle(node).backgroundImage.includes('data:image/webp;')))
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await chat.screenshot({ path: '/tmp/shiba-live-applied-' + width + '.png' })
    const back = chat.getByRole('button', { name: 'Back to conversations' })
    if (await back.isVisible()) await back.click()
    await chat.getByRole('button', { name: 'Aya', exact: true }).click()
    const readWallpaper = () => chat.locator('.room-chat-pane').evaluate(node => getComputedStyle(node).backgroundImage)
    assert.ok((await readWallpaper()).includes('rain-garden-'))
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await chat.screenshot({ path: '/tmp/shiba-wallpaper-other-chat-' + width + '.png' })
    await chat.getByRole('button', { name: 'Chat settings', exact: true }).click()
    await settings.getByRole('button', { name: 'Harbor', exact: true }).click()
    await closeButton.click()
    assert.ok((await readWallpaper()).includes('harbor-'))
    if (await back.isVisible()) await back.click()
    await chat.getByRole('button', { name: 'Friday films', exact: true }).click()
    assert.ok((await readWallpaper()).includes('data:image/webp;'))
    await page.reload()
    await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
    await chat.getByRole('button', { name: 'Aya', exact: true }).click()
    await chat.getByRole('heading', { name: 'Aya', exact: true }).waitFor()
    assert.ok((await readWallpaper()).includes('harbor-'))
    const send = chat.getByRole('button', { name: 'Send message' })
    assert.equal(await send.locator('svg.solar-plane-linear').count(), 1)
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) {
      await chat.getByRole('textbox', { name: 'Message' }).fill('See you at the screening!')
      await chat.locator('.room-chat-footer').screenshot({ path: '/tmp/shiba-send-' + width + '.png' })
    }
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
    const showChat = page.getByRole('button', { name: 'Show chat' })
    await showChat.click()
    const chatPanel = page.getByRole('region', { name: 'Room chat' })
    await chatPanel.getByRole('button', { name: 'Close chat' }).click()
    await chatPanel.waitFor({ state: 'hidden' })
    await showChat.waitFor()
    if (width === 390) {
      const cinema = page.getByRole('region', { name: 'Cinema window' })
      await cinema.getByRole('heading', { name: 'Friday films' }).waitFor()
      const stream = await cinema.getByRole('region', { name: 'Browser stream' }).elementHandle()
      await cinema.getByRole('button', { name: 'Show chat' }).click()
      const draft = cinema.getByRole('textbox', { name: 'Message' })
      await draft.fill('Meet you here.')
      for (const viewport of [{ width: 320, height: 460 }, { width: 660, height: 780 }]) {
        await page.setViewportSize(viewport)
        const box = await cinema.boundingBox()
        assert.equal(box.width, viewport.width)
        const field = await draft.boundingBox()
        assert.ok(field.y + field.height <= viewport.height)
      }
      await page.goBack()
      await cinema.getByRole('button', { name: 'Show chat' }).click()
      assert.equal(await draft.inputValue(), 'Meet you here.')
      await cinema.getByRole('button', { name: 'Close chat' }).click()
      await draft.waitFor({ state: 'hidden' })
      assert.ok(await stream.evaluate(node => node.isConnected))
    }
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
  await settings.getByRole('button', { name: 'Rename group' }).click()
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
    await account.getByRole('textbox', { name: 'Display name' }).waitFor()
    assert.equal(await account.getByRole('textbox', { name: 'Profile picture URL' }).count(), 0)
    assert.equal(await account.getByLabel('Upload profile picture').count(), Number(configured))
    await account.getByRole('button', { name: 'Close Settings' }).click()
    const rooms = page.getByRole('region', { name: 'Rooms window' })
    await rooms.getByRole('button', { name: 'Open Film club' }).click()
    await rooms.getByRole('button', { name: 'Group settings', exact: true }).click()
    const group = page.getByRole('dialog', { name: 'Group settings' })
    await group.getByRole('button', { name: 'Rename group' }).waitFor()
    assert.equal(await group.getByLabel('Group photo').count(), Number(configured))
    await group.getByRole('button', { name: 'Chat background' }).click()
    await page.getByRole('dialog', { name: 'Chat background' }).getByLabel('Choose photo').waitFor({ state: 'attached' })
  })
}

for (const role of ['member', 'admin']) {
  test('room invite access for ' + role, async t => {
    fixture = reset()
    fixture.room.my_role = role
    fixture.members[0].role = role
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    t.after(() => page.close())
    page.setDefaultTimeout(6000)
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
    await page.goto(origin)
    const rooms = page.getByRole('region', { name: 'Rooms window' })
    await rooms.getByRole('button', { name: 'Open Film club' }).click()
    await rooms.getByRole('heading', { name: 'Members' }).waitFor()
    const toggle = rooms.getByRole('button', { name: 'Invite a friend' })
    const field = rooms.getByRole('textbox', { name: 'Invite code' })
    assert.equal(fixture.inviteRequests, 0)
    assert.equal(await field.count(), 0)
    if (role === 'member') {
      assert.equal(await toggle.count(), 0)
      await rooms.getByRole('button', { name: 'Group settings' }).click()
      await page.getByRole('dialog', { name: 'Group settings' }).getByRole('heading', { name: 'Members' }).waitFor()
      assert.equal(await page.getByRole('button', { name: 'Invite friends' }).count(), 0)
      assert.equal(fixture.inviteRequests, 0)
      return
    }
    for (let i = 1; i <= 2; i++) {
      await toggle.press('Enter')
      assert.equal(await field.inputValue(), code)
      assert.equal(fixture.inviteRequests, i)
      await toggle.press('Enter')
      await field.waitFor({ state: 'detached' })
    }
    fixture.room.my_role = 'member'
    await toggle.press('Enter')
    await rooms.getByText('Couldn’t load the invite.').waitFor()
    assert.equal(await field.count(), 0)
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
  await app('Cinema').getByRole('button', { name: 'People in Film club' }).waitFor()
  assert.equal(await app('Cinema').locator('.shiba-skeleton-art').count(), 0)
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
  const failure = page.locator('.shiba-toast[data-type="error"]')
  await failure.getByRole('button', { name: 'Dismiss notification' }).click()
  await failure.waitFor({ state: 'hidden' })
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
  test('window headers and content share one gutter at ' + width + 'px', async t => {
    fixture = { ...reset(), accepted: true }
    await checkAppLayout(t, browser, origin, width)
  })
}

for (const width of [1320, 390]) {
  test('Friend actions and idle rooms at ' + width, async t => {
    fixture = { ...reset(), accepted: true }
    await checkFriendActions(t, browser, origin, width, fixture)
  })
}

test('Start a show opens the selected room with a start intent', async t => {
  fixture = reset()
  const page = await browser.newPage()
  t.after(() => page.close())
  page.setDefaultTimeout(6000)
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin)
  await page.getByRole('button', { name: 'Open Rooms', exact: true }).click()
  await page.getByRole('button', { name: 'Start a show' }).click()
  const starting = page.waitForRequest(request => new URL(request.url()).searchParams.get('action') === 'start-call')
  await page.getByRole('dialog', { name: 'Start a show' }).getByRole('button', { name: 'Film club' }).click()
  await starting
  assert.equal(new URL(page.url()).pathname, '/rooms/' + roomId)
})
