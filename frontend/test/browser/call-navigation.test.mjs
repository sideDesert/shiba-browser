import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { serveFixture } from './fixture.mjs'

const fixture = `
  import '/src/styles.css'
  import { createElement as h, useEffect, useState } from 'react'
  import { createRoot } from 'react-dom/client'
  import { QueryClientProvider } from '@tanstack/react-query'
  import { createQueryClient } from '/src/lib/query.ts'
  import { ConnectedLounge } from '/src/features/lounge/live-application.tsx'
  import { useLiveScreening } from '/src/application/lounge/aqua/live-screening.tsx'
  import { liveApi } from '/src/features/rooms/live-api.ts'
  import { connectPreview, selfId } from '/stories/application-data.ts'
  import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'

  connectPreview()
  window.events = []
  liveApi.joinCall = async id => {
    events.push('join:' + id)
    return { callId: 'live' }
  }
  liveApi.leaveCall = async (id, call) => events.push('leave:' + id + ':' + call)
  function Shell({ lounge, loungeDock, onLoungeVisible }) {
    useEffect(() => onLoungeVisible(true), [onLoungeVisible])
    return h('main', { style: { display: 'flex', height: '100vh' } },
      h('div', { style: { flex: 1, minWidth: 0, containerType: 'size' } }, lounge), loungeDock)
  }
  function App() {
    const [routeRoom, route] = useState()
    return h(ConnectedLounge, {
      userId: selfId, Shell, useScreening: useLiveScreening, routeRoom,
      enter: id => route({ id, name: 'Late Show' }),
      leave: () => { events.push('exit'); route(undefined) },
    })
  }
  // Keep BrowserCall admission, event handlers and teardown real. Substitute only media transport.
  const attach = BrowserCall.prototype.attach
  BrowserCall.prototype.attach = function (room, ...args) {
    room.connect = async () => {
      events.push('connect')
      const context = new AudioContext()
      const destination = context.createMediaStreamDestination()
      const audioTrack = {
        attach(element) { element.srcObject = destination.stream; events.push('attach') },
        detach(element) { element.srcObject = null; events.push('detach'); void context.close() },
        setVolume() {},
      }
      const identity = crypto.randomUUID()
      room.remoteParticipants.set(identity, {
        identity, name: 'Maya', getTrackPublication() {}, videoTrackPublications: new Map(),
        audioTrackPublications: new Map([['audio', { trackSid: 'audio', audioTrack }]]),
      })
    }
    room.disconnect = async () => events.push('disconnect')
    room.localParticipant.setMicrophoneEnabled = async enabled => {
      Object.defineProperty(room.localParticipant, 'isMicrophoneEnabled', { configurable: true, value: enabled })
      events.push('mic:' + enabled)
    }
    return attach.call(this, room, ...args)
  }
  createRoot(document.body).render(h(QueryClientProvider, { client: createQueryClient() }, h(App)))
`

test('messaging a friend keeps the same call, settings and mic until explicit leave', async t => {
  const open = await serveFixture(t, 'call-navigation', fixture, undefined, ['src/features/lounge/live-application.tsx'])
  const page = await open(t, chromium, { viewport: { width: 1320, height: 840 } }, 90000)
  page.setDefaultTimeout(12000)

  const button = name => page.getByRole('button', { name, exact: true })
  const events = () => page.evaluate(() => window.events)
  await page.getByText('Late Show', { exact: true }).first().click()
  await button('Join Call').click()
  await page.locator('[aria-label="Unmute mic"]:enabled').waitFor()
  await button('Unmute mic').press('Enter')
  await button('Mute mic').waitFor()
  const audio = await page.locator('audio').elementHandle()
  const joined = await events()
  assert.ok(joined[0].startsWith("join:"))
  assert.deepEqual(joined, [joined[0], 'connect', 'attach', 'mic:true'])
  await button('June').click()
  await page.getByRole('textbox', { name: 'Message' }).fill('Still here')
  await button('Send').click()
  await page.locator('.aq-bubble').getByText('Still here').waitFor()
  await button('Rooms').click()
  assert.ok(await audio.evaluate(el => el.isConnected && el.srcObject.active))
  assert.deepEqual(await events(), joined)
  await button('Late Show · Settings').click()
  await button('Invite friends').waitFor()
  await button('Done').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await button('Tokyo Radio').click()
  await button('Return to Call').click()
  assert.deepEqual(await events(), joined)
  await button('Mute mic').press('Enter')
  await button('Leave call').press('Enter')
  await page.waitForFunction(() => events.includes('exit'))
  await page.waitForFunction(() => events.includes('detach'))
  const final = await events()
  assert.equal(final.filter(event => event === 'detach').length, 1)
  assert.deepEqual(final.filter(event => event !== 'detach'),
    [...joined, 'mic:false', 'disconnect', joined[0].replace('join:', 'leave:') + ':live', 'exit'])
})
