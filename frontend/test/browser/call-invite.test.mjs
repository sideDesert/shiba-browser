import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, devices } from 'playwright-core'
import { serveFixture } from './fixture.mjs'

const roomId = '507da48a-6177-406f-ad92-3ecfcc84e89b'
const callId = '94318f13-b877-4808-9b41-7d726ff4c118'
const fixture = `
  import '/src/styles.css'
  import { createElement as h, useEffect } from 'react'
  import { createRoot } from 'react-dom/client'
  import { QueryClientProvider } from '@tanstack/react-query'
  import { ConnectedLounge } from '/src/features/lounge/live-application.tsx'
  import { useLiveScreening } from '/src/application/lounge/aqua/live-screening.tsx'
  import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'
  import { liveApi } from '/src/features/rooms/live-api.ts'
  import { friendsApi } from '/src/features/friends/friends-api.ts'
  import { createQueryClient } from '/src/lib/query.ts'

  const room = { id: '${roomId}', name: 'Movie night', role: 'admin', screeningState:'call', screeningViewers:2 }
  const caller = { id: 'alice', name: 'Alice' }
  const friend = { id: 'bob', name: 'Bob' }
  const outsider = { id: 'eve', name: 'Eve' }
  const present = { id: 'mike', name: 'Mike' }
  const events = window.events = []
  window.run = (recipient, admin = true) => {
    room.role = admin ? 'admin' : 'member'
    let joined = !recipient
    const me = recipient ? friend : caller
    const friends = recipient ? [caller] : [friend, outsider, present]
    friendsApi.list = async () => ({ friends, sent: [], received: [] })
    liveApi.invitations = async () => []
    liveApi.listRooms = async () => joined ? [room] : []
    liveApi.roomMembers = async () => [caller, friend, present]
    liveApi.getInviteCode = async () => { events.push('code'); return 'invite_code' }
    liveApi.activeCall = async () => window.ended ? null : '${callId}'
    liveApi.history = async () => []
    liveApi.subscribe = () => () => {}
    liveApi.directHistory = async () => recipient ? [{ id: 'delivery', author: 'Alice', userId: 'alice', createdAt:'2026-01-01T00:00:00Z', content: recipient }] : []
    liveApi.directSend = async (id, content) => { events.push([id, content]) }
    liveApi.joinRoom = async code => { events.push(['room', code]); joined = true; return room }
    BrowserCall.prototype.watch = function () {
      this.connect = (action, expected) => events.push([action, expected, this.roomId])
      if (!recipient && this.roomId) {
        this.callId = '${callId}'
        this.update({ phase:'connected', cameras:[caller, present], camera:true, microphone:true })
        return () => events.push('left')
      }
    }
    function Shell({ lounge, loungeDock, onLoungeVisible }) {
      useEffect(() => onLoungeVisible(true), [])
      return h('div', { className:'sv-front', 'data-finish': 'Tape deck', 'data-lounge-theme': 'dark' },
        h('div', { className:'aqua-window', style:{ height:'65dvh', containerType:'size' } }, lounge), loungeDock)
    }
    createRoot(document.querySelector('main')).render(h(QueryClientProvider, { client: createQueryClient() },
      h(ConnectedLounge, { userId: me.id, Shell, canUpload:false, useScreening:useLiveScreening })))
  }
`

test('call invitations protect room access and preserve connected participants', async t => {
  const open = await serveFixture(t, 'call-invite', fixture, '<main></main>', ['src/features/lounge/live-application.tsx'])
  const page = await open(t, chromium, { ...devices['iPhone 15'], reducedMotion: 'reduce' }, 90000)
  page.setDefaultTimeout(8000)
  const button = name => page.getByRole('button', { name, exact: true })
  const run = async (...args) => page.evaluate(args => window.run(...args), args)
  await run(null)
  const show = button('Show call controls')
  await page.locator('.camera-dock').waitFor()
  if (await show.isVisible()) await show.click()
  await button('Invite to call').click()
  const dialog = page.getByRole('dialog', { name: 'Invite to Movie night' })
  await dialog.waitFor()
  if (process.env.SHIBA_INVITE_SCREENSHOT) await page.screenshot({ path: process.env.SHIBA_INVITE_SCREENSHOT })
  await button('Invite Bob').click()
  await button('Sent to Bob').waitFor()
  assert.equal(await button('Invite Mike').count(), 0)
  await button('Invite Eve').click()
  await dialog.getByText("read its history").waitFor()
  await button('Cancel').click()
  const origin = new URL(page.url()).origin
  const member = origin + '/rooms/' + roomId + '?call=' + callId
  assert.deepEqual(await page.evaluate(() => events), [['bob', member]])
  await button('Invite Eve').click()
  await button('Send invite').click()
  await button('Sent to Eve').waitFor()
  await button('Done').click()
  const outsider = origin + '/join/invite_code?call=' + callId
  assert.deepEqual(await page.evaluate(() => events), [['bob', member], 'code', ['eve', outsider]])
  assert.equal(await button('Mute mic').getAttribute('aria-pressed'), 'true')
  await page.reload({ timeout: 90000 })
  await run(null, false)
  await page.locator('.camera-dock').waitFor()
  if (await show.isVisible()) await show.click()
  await button('Invite to call').click()
  await dialog.getByText('Admin invite required').waitFor()
  assert.equal(await button('Invite Eve').count(), 0)
  await page.evaluate(() => { window.ended = true })
  await button('Invite Bob').click()
  await dialog.getByText('This call has ended.').waitFor()
  assert.deepEqual(await page.evaluate(() => events), [])
  await page.reload({ timeout: 90000 })
  await run(outsider)
  await button('Join room and call').click()
  await page.waitForFunction(() => events.length === 2)
  assert.deepEqual(await page.evaluate(() => events), [['room', 'invite_code'], ['join', callId, roomId]])
})
