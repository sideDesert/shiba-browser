import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { serveFixture } from './fixture.mjs'

const fixture = `
  import '/src/styles.css'
  import { createElement as h } from 'react'
  import { createRoot } from 'react-dom/client'
  import { QueryClientProvider } from '@tanstack/react-query'
  import { createQueryClient } from '/src/lib/query.ts'
  import { ConnectedLounge } from '/src/features/lounge/live-application.tsx'
  import { Console } from '/src/application/service/service.tsx'
  import { useLiveScreening } from '/src/application/lounge/aqua/live-screening.tsx'
  import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'
  import { liveApi } from '/src/features/rooms/live-api.ts'
  import { connectPreview, selfId } from '/stories/application-data.ts'

  connectPreview()
  const events = window.events = []
  const callId = crypto.randomUUID()
  liveApi.startCall = async () => { events.push('start'); return { callId } }
  liveApi.startBrowser = async (id, current) => events.push(current === callId ? 'launch' : 'unexpected call')
  liveApi.browserStartup = async () => ({ callId, terminal: true })
  liveApi.stopBrowser = async () => events.push('stop')
  liveApi.leaveCall = async () => events.push('leave')
  const attach = BrowserCall.prototype.attach
  BrowserCall.prototype.attach = function(room, sdk, credentials) {
    room.localParticipant.createTracks = async () => []
    room.localParticipant.setMicrophoneEnabled = async () => {}
    room.connect = async () => { room.state = 'connected'; events.push('connect') }
    room.disconnect = async () => events.push('disconnect')
    Object.defineProperty(room.localParticipant, 'identity', { value: selfId })
    const identity = 'browser-' + selfId + '-' + crypto.randomUUID()
    const worker = { identity, videoTrackPublications: new Map(), audioTrackPublications: new Map() }
    window.publish = () => {
      room.remoteParticipants.set(identity, worker)
      room.emit(sdk.RoomEvent.ParticipantConnected, worker)
    }
    window.drop = () => {
      room.remoteParticipants.delete(identity)
      room.emit(sdk.RoomEvent.ParticipantDisconnected, worker)
    }
    return attach.call(this, room, sdk, credentials)
  }
  function Shell(props) {
    return h(Console, { ...props, initialApp: 'Lounge', initiallyPowered: true })
  }
  createRoot(document.querySelector('main')).render(h(QueryClientProvider, { client: createQueryClient() },
    h(ConnectedLounge, { Shell, userId: selfId, canUpload: false, useScreening: useLiveScreening })))
`

test('mobile Lounge offers a working retry over the toolbar after launch failure and worker loss', async t => {
  const open = await serveFixture(t, 'browser-recovery', fixture, '<main></main>', ['src/features/lounge/live-application.tsx'])
  const page = await open(t, chromium, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 90000)
  page.setDefaultTimeout(20000)
  const button = name => page.getByRole('button', { name, exact: true })
  await page.getByRole('textbox', { name: 'Message' }).waitFor()
  await button('Start Screening').tap()
  await button('Retry').tap()
  await page.waitForFunction(() => events.length >= 4)
  await page.evaluate(() => window.publish())
  await button('Stop Browser').waitFor()
  await page.evaluate(() => window.drop())
  await button('Retry').waitFor()
  await page.evaluate(() => window.publish())
  await button('Retry').waitFor({ state: 'hidden' })
  await button('Stop Browser').waitFor()
  await page.evaluate(() => window.drop())
  await button('Retry').tap()
  await page.waitForFunction(() => events.length >= 5)
  await button('Stop Browser').tap()
  await button('Start Browser').waitFor()
  assert.deepEqual(await page.evaluate(() => events), ['start', 'connect', 'launch', 'launch', 'launch', 'stop'])
})
