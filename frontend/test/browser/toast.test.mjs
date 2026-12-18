import { watchAudioOutput } from './audio-output.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const host = { id: 'fab5b3bb-6d21-4f59-86b4-33d38c803bc8', display_name: 'Rowan', friend_number: 100001 }
const existingRequest = { id: '94318f13-b877-4808-9b41-b36c224628bf',
  from_user: { id: '019cab19-338a-4bb5-9ce8-55d08e6656a2', display_name: 'Aya' } }
const incomingRequest = { id: '8cefcb62-1dc5-4c92-8caa-30f4feae83cc',
  from_user: { id: '37cd8df0-6282-4ba5-9bf8-c8936f94661c', display_name: 'Mika' } }
const room = { id: '507da48a-6177-406f-ad92-3ecfcc84e89b', name: 'Friday Films', my_role: 'master', invite_code: 'Tr7_9ysWLqe54P' }

test('Notification polling, chimes, badges and conversation reads', async t => {
  let received = [existingRequest]
  let chats = []
  let read
  const backend = createServer(async (request, response) => {
    if (request.url.startsWith('/api/notifications')) {
      assert.equal(request.headers.authorization, 'Bearer test-session')
      if (request.method === 'POST') {
        let body = ''
        for await (const chunk of request) body += chunk
        read = JSON.parse(body)
        chats = chats.filter(item => item.id !== read.id)
        response.writeHead(204)
        return response.end()
      }
      response.writeHead(200, { 'Content-Type': 'application/json' })
      return response.end(JSON.stringify([...received.map(({ id, from_user }) => ({
        kind: 'request', id, name: from_user.display_name, target: from_user.id, count: 1, invites: 0, latestInvite: false,
      })), ...chats]))
    }
    if (request.method === 'GET' && request.url === '/api/friends/' + existingRequest.from_user.id + '/messages') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      return response.end(JSON.stringify(chats.filter(item => item.kind === 'direct').map(item => ({
        id: item.id, userId: item.target, author: item.name, content: 'Movie tonight?', createdAt: new Date().toISOString(),
      }))))
    }
    const routes = {
      '/api/users/me': host,
      '/api/friends': { friends: [{ friend: existingRequest.from_user }] },
      '/api/friends/requests': { received, sent: [] },
      '/api/chatrooms': { chatrooms: [room] },
      ['/api/chatrooms/' + room.id + '/invite']: { invite_code: room.invite_code },
      ['/api/chatrooms/' + room.id + '/members']: { members: [{ user: host, role: 'master' }] },
      ['/api/friends/' + existingRequest.from_user.id + '/messages']: {
        id: 'invite', author: host.display_name, userId: host.id, createdAt: new Date().toISOString(), content: 'Room invitation',
      },
    }
    const body = routes[request.url]
    response.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body ?? {}))
  }).listen(0, '127.0.0.1')
  t.after(() => backend.close())
  await once(backend, 'listening')
  const previous = process.env.SHIBA_API_URL
  process.env.SHIBA_API_URL = 'http://127.0.0.1:' + backend.address().port
  t.after(() => {
    if (previous === undefined) delete process.env.SHIBA_API_URL
    else process.env.SHIBA_API_URL = previous
  })
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const browser = await chromium.launch()
  t.after(() => browser.close())

  for (const width of [1320, 390, 320]) {
    await t.test(width + 'px', async t => {
      received = [existingRequest]
      chats = []
      read = undefined
      const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: width < 660,
        colorScheme: width === 1320 ? 'dark' : 'light' })
      page.setDefaultTimeout(6000)
      t.after(() => page.close())
      await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
      await page.addInitScript(watchAudioOutput)
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'setAppBadge', { value: async count => { window.appBadge = count } })
      })
      await page.goto(origin)
      await page.locator('button[aria-label="Open Friends"][aria-description="1 pending friend request"]').waitFor()
      const notifications = page.getByRole('region', { name: 'Notifications' })
      assert.equal(await notifications.count(), 0)
      await page.waitForFunction(() => window.appBadge === 1 && document.title.startsWith('(1) '))
      await page.getByRole('button', { name: 'Open Rooms', exact: true }).click()
      await page.waitForFunction(() => window.notificationAudio && window.notificationAudio.state === 'running')
      assert.equal(await page.evaluate(() => window.sounds.length), 0)

      received = [existingRequest, incomingRequest]
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
      await notifications.getByText('Friend request', { exact: true }).waitFor()
      await notifications.getByText('From Mika', { exact: true }).waitFor()
      await page.waitForFunction(() => window.appBadge === 2 && window.sounds.length === 1 && document.title.startsWith('(2) '))
      const view = notifications.getByRole('button', { name: 'View requests' })
      const dismiss = notifications.getByRole('button', { name: 'Dismiss notification' })
      const actionBox = await view.boundingBox()
      const dismissBox = await dismiss.boundingBox()
      assert.equal(actionBox.y + actionBox.height / 2, dismissBox.y + dismissBox.height / 2)
      assert.ok(dismissBox.x + dismissBox.width < width)
      if (width < 660) assert.ok(actionBox.height >= 44 && dismissBox.height >= 44 && dismissBox.width >= 44)
      if (width === 1320) {
        const top = page.locator('.desk-topbar')
        const shortcut = top.getByRole('button', { name: '2 friend requests' })
        const bar = await top.boundingBox()
        const box = await shortcut.boundingBox()
        assert.ok(box.y >= bar.y + 3 && box.y + box.height <= bar.y + bar.height - 3)
        if (process.env.SHIBA_SOCIAL_SCREENSHOTS) {
          await shortcut.hover()
          await top.screenshot({ path: '/tmp/shiba-requests-hover.png' })
          await page.mouse.move(100, 100)
        }
      }
      if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-banner-' + width + '.png' })
      await view.click()
      await page.getByRole('button', { name: 'Accept request from Mika', exact: true }).waitFor()
      await notifications.waitFor({ state: 'hidden' })
      const requests = width < 660
        ? page.getByRole('tab', { name: 'Requests 2', selected: true })
        : page.getByRole('navigation', { name: 'People sections' }).getByRole('button', { name: 'Requests 2' })
      const badgeStyle = element => {
        const { backgroundColor, color, height, borderRadius, boxShadow } = getComputedStyle(element)
        return { backgroundColor, color, height, borderRadius, boxShadow }
      }
      const requestBadge = requests.getByText('2', { exact: true })
      assert.deepEqual(await requestBadge.evaluate(badgeStyle), await page.locator('[aria-label="Open Friends"] .desk-icon-badge').evaluate(badgeStyle))
      if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-requests-' + width + '.png' })
      assert.equal(await page.evaluate(() => window.appBadge), 2)

      received = []
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
      await page.waitForFunction(() => window.appBadge === 0 && document.title === 'Desktop · Shiba')
      assert.equal(await page.evaluate(() => window.sounds.length), 1)

      await page.getByRole('button', { name: 'Open Rooms', exact: true }).click()
      await page.getByRole('button', { name: 'Open Friday Films', exact: true }).click()
      await page.getByRole('button', { name: 'Invite a friend', exact: true }).click()
      await page.getByRole('button', { name: 'Send invite', exact: true }).click()
      await notifications.getByText('Invitation sent', { exact: true }).waitFor()
      await notifications.getByText('Aya · Friday Films', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => window.sounds.length), 1)
      await dismiss.click()
      await notifications.waitFor({ state: 'hidden' })

      const dm = { kind: 'direct', target: existingRequest.from_user.id, name: 'Aya', id: crypto.randomUUID(),
        count: 1, invites: 1, latestInvite: true }
      chats = [dm]
      if (width !== 1320) await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
      await notifications.getByText('Room invitation', { exact: true }).waitFor({ timeout: 8500 })
      await page.waitForFunction(() => window.appBadge === 1 && window.sounds.length === 2)
      const again = page.waitForResponse(response => response.url().endsWith('/api/notifications'))
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
      await again
      await notifications.getByRole('button', { name: 'View', exact: true }).click()
      await page.getByText('Movie tonight?', { exact: true }).waitFor()
      await page.waitForFunction(() => window.appBadge === 0)
      assert.deepEqual(read, { kind: 'direct', id: dm.id })
      assert.equal(await page.evaluate(() => window.sounds.length), 2)
      chats = [{ ...dm, kind: 'group', target: room.id, id: crypto.randomUUID(), name: room.name, count: 3, invites: 0, latestInvite: false }]
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
      await notifications.getByText('Group message', { exact: true }).waitFor()
      await page.waitForFunction(() => window.appBadge === 3 && window.sounds.length === 3)
      await page.locator('button[aria-label="Open Chat"][aria-description="3 unread"] .desk-icon-badge').waitFor({ state: 'attached' })
      assert.deepEqual(await page.evaluate(() => window.sounds), [734, 734, 265])
      await page.waitForFunction(() => window.audioPeaks.length === 3)
      assert.ok(await page.evaluate(() => window.audioPeaks.every(peak => peak > .01)))
      chats.push({ ...dm, target: crypto.randomUUID(), id: crypto.randomUUID(), count: 2, invites: 1, latestInvite: false })
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
      await page.waitForFunction(() => window.appBadge === 5)
      assert.deepEqual(await page.evaluate(() => window.sounds), [734, 734, 265, 734])
      chats.pop()
      await page.reload()
      await page.waitForFunction(() => window.appBadge === 3)
      assert.equal(await page.evaluate(() => window.sounds.length), 0)
      assert.equal(await notifications.count(), 0)
      chats.push({ ...dm, id: crypto.randomUUID(), invites: 0, latestInvite: false })
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
      await notifications.getByText('Direct message', { exact: true }).waitFor()
      await page.waitForFunction(() => window.appBadge === 4)
      assert.equal(await page.evaluate(() => window.sounds.length), 0)
      await page.getByRole('button', { name: 'Open Settings', exact: true }).click()
      await page.getByRole(width < 660 ? 'tab' : 'button', { name: 'Sounds', exact: true }).click()
      if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-sounds-' + width + '.png' })
      const toggle = name => page.getByRole('checkbox', { name, exact: true })
      assert.ok(await toggle('Room joins').isChecked())
      assert.ok(await toggle('Room leaves').isChecked())
      for (const event of ['remote handover', 'room joins', 'room leaves']) {
        await page.getByRole('button', { name: 'Play ' + event + ' sound' }).click()
      }
      assert.deepEqual(await page.evaluate(() => window.sounds), [500, 505, 435])
      await toggle('Messages').press('Space')
      assert.equal(await toggle('Messages').isChecked(), false)
      await page.getByText('Notification sounds', { exact: true }).click()
      assert.ok(await toggle('Room joins').isDisabled())
      await page.getByText('Notification sounds', { exact: true }).click()
      assert.equal(await toggle('Messages').isChecked(), false)
      chats.push({ ...dm, target: crypto.randomUUID(), id: crypto.randomUUID(), name: 'Kai', invites: 0, latestInvite: false })
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
      await notifications.getByText('From Kai', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => window.sounds.length), 3)
      await toggle('Messages').press('Space')
      chats.push({ ...dm, target: crypto.randomUUID(), id: crypto.randomUUID(), name: 'Noa', invites: 0, latestInvite: false })
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
      await page.waitForFunction(() => window.audioPeaks.length === 4)
      assert.deepEqual(await page.evaluate(() => window.sounds), [500, 505, 435, 265])
      assert.ok(await page.evaluate(() => window.audioPeaks.every(peak => peak > .01)))
    })
  }
})
