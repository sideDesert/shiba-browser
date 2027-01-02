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
  window.run = (recipient, direct = false) => {
    const client = createQueryClient()
    window.refreshDirect = () => client.refetchQueries({ queryKey: ['direct-session'] })
    let active = null
    liveApi.directSession = async () => {
      if (window.offline) throw Error('Connection lost')
      return active
    }
    liveApi.changeDirect = async command => {
      events.push(command)
      if (command.action === 'end') return new Promise((resolve, reject) => {
        window.finishEnd = () => resolve(null)
        window.failEnd = () => {
          window.offline = true
          reject(Error('Connection lost'))
        }
      })
      if (command.action === 'invite') return active
      const id = active ? crypto.randomUUID() : room.id
      active = { id, peer: present.id, name: present.name, outgoing: true, mode: 'call', accepted: true, roomReady: true }
      return active
    }
    liveApi.leaveCall = async () => {}
    liveApi.screeningChanged = async () => {}
    let joined = !recipient && !direct
    const me = recipient ? friend : caller
    const friends = recipient ? [caller] : [present, friend, outsider]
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
        this.admitted = { callId: '${callId}' }
        this.update({ phase:'connected', cameras:[caller, present], camera:true, microphone:true })
        return () => events.push('left')
      }
    }
    function Shell({ lounge, loungeDock, onLoungeVisible }) {
      useEffect(() => onLoungeVisible(true), [])
      return h('div', { className:'sv-front', 'data-finish': 'Tape deck', 'data-lounge-theme': 'dark' },
        h('div', { className:'aqua-window', style:{ height:'65dvh', containerType:'size' } }, lounge), loungeDock)
    }
    createRoot(document.querySelector('main')).render(h(QueryClientProvider, { client },
      h(ConnectedLounge, { userId: me.id, Shell, canUpload:false, useScreening:useLiveScreening })))
  }
`

test('only direct calls offer guest invitations and existing room links still open', async t => {
  const open = await serveFixture(t, 'call-invite', fixture, '<main></main>', ['src/features/lounge/live-application.tsx'])
  const page = await open(t, chromium, { ...devices['iPhone 15'], reducedMotion: 'reduce' }, 90000)
  page.setDefaultTimeout(8000)
  const button = name => page.getByRole('button', { name, exact: true })
  const run = async (...args) => page.evaluate(args => window.run(...args), args)
  await run(null)
  const show = button('Show call controls')
  await page.locator('.camera-dock').waitFor()
  if (await show.isVisible()) await show.click()
  assert.equal(await button('Invite to call').count(), 0)
  await page.reload({ timeout: 90000 })
  await run(null, true)
  await button('Call / Screen').click()
  await button('Call').click()
  await page.locator('.camera-dock').waitFor()
  if (await show.isVisible()) await show.click()
  await button('Invite to call').click()
  const dialog = page.getByRole('dialog', { name: 'Invite to call' })
  await dialog.waitFor()
  await button('Invite Bob').waitFor()
  if (process.env.SHIBA_INVITE_SCREENSHOT) await page.screenshot({ path: process.env.SHIBA_INVITE_SCREENSHOT, scale: 'css' })
  assert.equal(await button('Invite Mike').count(), 0)
  await button('Invite Bob').click()
  await button('Sent to Bob').waitFor()
  await button('Done').click()
  assert.equal(await button('Mute mic').getAttribute('aria-pressed'), 'true')
  const actions = await page.evaluate(() => events)
  assert.deepEqual(actions.at(-1), { action: 'invite', id: roomId, callId, guest: 'bob' })
  assert.ok(!actions.includes('left') && !actions.includes('code'))
  await t.test('an offline direct end dismisses the call and cannot close its replacement', async () => {
    if (await show.isVisible()) await show.click()
    await button('Leave call').click()
    await page.waitForFunction(() => !!window.finishEnd)
    await page.locator('.camera-dock').waitFor({ state: 'hidden' })
    await page.evaluate(() => window.refreshDirect())
    await button('Call / Screen').click()
    await button('Call').click()
    await page.locator('.camera-dock').waitFor()
    await page.evaluate(async () => {
      window.finishEnd()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    assert.ok(await page.locator('.camera-dock').isVisible())
    const ends = await page.evaluate(() => events.filter(event => event.action === 'end'))
    assert.deepEqual(ends, [{ action: 'end', id: roomId }])
  })
  await t.test('a rejected direct end never rejoins when the original session is returned', async () => {
    if (await show.isVisible()) await show.click()
    await button('Leave call').click()
    await page.waitForFunction(() => events.filter(event => event.action === 'end').length === 2)
    await page.evaluate(() => window.failEnd())
    await button('Call / Screen').waitFor()
    await page.evaluate(() => {
      window.offline = false
      return window.refreshDirect()
    })
    await button('View call').waitFor()
    assert.equal(await page.locator('.camera-dock').count(), 0)
  })
  const outsider = new URL(page.url()).origin + '/join/invite_code?call=' + callId
  await page.reload({ timeout: 90000 })
  await run(outsider)
  await button('Join room and call').click()
  await page.waitForFunction(() => events.length === 2)
  assert.deepEqual(await page.evaluate(() => events), [['room', 'invite_code'], ['join', callId, roomId]])
})
