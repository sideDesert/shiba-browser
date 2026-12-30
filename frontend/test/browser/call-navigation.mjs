import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { serveFixture } from './fixture.mjs'

const isolatedShell = `
  function Shell({ lounge, loungeDock, onLoungeVisible }) {
    useEffect(() => onLoungeVisible(true), [onLoungeVisible])
    return h('main', { style: { display: 'flex', height: '100vh' } },
      h('div', { style: { flex: 1, minWidth: 0, containerType: 'size' } }, lounge), loungeDock)
  }
`

export const callFixture = (shell = isolatedShell, setup = '') => `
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
  window.callMedia = { opened: 0, attached: 0, detached: 0, stopped: 0, closed: 0 }
  liveApi.joinCall = async id => {
    events.push('join:' + id)
    return { callId: 'live' }
  }
  liveApi.leaveCall = async (id, call) => events.push('leave:' + id + ':' + call)
  ${shell}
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
      room.state = 'connected'
      events.push('connect')
      const context = new AudioContext()
      const destination = context.createMediaStreamDestination()
      const { stream } = destination
      const media = window.callMedia
      media.opened++
      const audioTrack = {
        attach(element) {
          element.srcObject = stream
          events.push('attach')
          media.attached++
        },
        detach(element) {
          if (element.srcObject !== stream) throw Error('Wrong remote audio stream')
          element.srcObject = null
          events.push('detach')
          media.detached++
          // The fake transport owns the stream. Release it only when the app detaches.
          const [track] = stream.getAudioTracks()
          track.stop()
          void context.close().then(() => {
            if (track.readyState === 'ended' && !stream.active) media.stopped++
            if (context.state === 'closed') media.closed++
          })
        },
        setVolume() {},
      }
      const identity = crypto.randomUUID()
      room.remoteParticipants.set(identity, {
        identity, name: 'Maya', getTrackPublication() {}, videoTrackPublications: new Map(),
        audioTrackPublications: new Map([['audio', { trackSid: 'audio', audioTrack }]]),
      })
    }
    room.disconnect = async () => events.push('disconnect')
    ${setup}
    room.localParticipant.createTracks = async () => [{ source: 'camera', stop() {} }]
    room.localParticipant.publishTrack = async track => {
      room.localParticipant.trackPublications.set(track.source, { source: track.source, track })
      await room.localParticipant.setCameraEnabled(true)
    }
    room.localParticipant.setCameraEnabled = async enabled => {
      Object.defineProperty(room.localParticipant, 'isCameraEnabled', { configurable: true, value: enabled })
    }
    room.localParticipant.setMicrophoneEnabled = async enabled => {
      Object.defineProperty(room.localParticipant, 'isMicrophoneEnabled', { configurable: true, value: enabled })
      events.push('mic:' + enabled)
    }
    return attach.call(this, room, ...args)
  }
  createRoot(document.body).render(h(QueryClientProvider, { client: createQueryClient() }, h(App)))
`

export const fixture = callFixture()

export async function openCallNavigation(t, engine = chromium) {
  const open = await serveFixture(t, 'call-navigation', fixture, undefined, ['src/features/lounge/live-application.tsx'])
  return open(t, engine, { viewport: { width: 1320, height: 840 } }, 90000)
}

export async function navigateCall(page, text = 'Still here', checkpoint = async () => {}) {
  const button = name => page.getByRole('button', { name, exact: true })
  const events = () => page.evaluate(() => window.events)
  await page.getByText('Late Show', { exact: true }).first().click()
  const cycle = await page.evaluate(() => {
    if (window.callMedia.opened) window.events.length = 0
    return window.callMedia.opened + 1
  })
  await button('Join Call').click()
  await button('Turn camera off').waitFor()
  await button('Mute mic').waitFor()
  const audio = await page.locator('audio').elementHandle()
  const joined = await events()
  assert.ok(joined[0].startsWith('join:'))
  assert.deepEqual(joined, [joined[0], 'connect', 'attach', 'mic:true'])
  await checkpoint('joined')
  await button('June').click()
  await page.getByRole('textbox', { name: 'Message' }).fill(text)
  await button('Send').click()
  await page.locator('.aq-bubble').filter({ hasText: text }).waitFor()
  await checkpoint('chat')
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
  await page.waitForFunction(cycle => window.callMedia.closed === cycle, cycle)
  assert.ok(await audio.evaluate(el => !el.isConnected && el.srcObject === null))
  await audio.dispose()
  assert.deepEqual(await page.evaluate(() => window.callMedia), {
    opened: cycle, attached: cycle, detached: cycle, stopped: cycle, closed: cycle,
  })
  const final = await events()
  assert.equal(final.filter(event => event === 'detach').length, 1)
  assert.deepEqual(final.filter(event => event !== 'detach'),
    [...joined, 'mic:false', 'disconnect', joined[0].replace('join:', 'leave:') + ':live', 'exit'])
  await checkpoint('left')
}
