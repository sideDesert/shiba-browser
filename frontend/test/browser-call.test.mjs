import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RoomEvent } from 'livekit-client'
import { createServer } from 'vite'

test('stopping stays pending until the shared browser leaves LiveKit', async t => {
  const vite = await createServer({
    configFile: false, ssr: { noExternal: ['livekit-client'] },
    server: { middlewareMode: true, ws: false, watch: null },
    plugins: [{
      name: 'offline-room', enforce: 'pre',
      resolveId: id => id === 'livekit-client' ? '\0offline-room' : null,
      load: id => id === '\0offline-room' ? `
        import { EventEmitter } from 'node:events'
        export const RoomEvent = ${JSON.stringify(RoomEvent)}
        export const Track = { Source: {} }
        export class Room extends EventEmitter {
          remoteParticipants = new Map()
          localParticipant = { identity: 'alice', getTrackPublication() {} }
          async connect() {}
        }
      ` : null,
    }],
  })
  t.after(() => vite.close())
  const { BrowserCall, connectedStageStatus } = await vite.ssrLoadModule('/src/features/rooms/media/browser-call.ts')
  const { liveApi } = await vite.ssrLoadModule('/src/features/rooms/live-api.ts')
  const { createQueryClient } = await vite.ssrLoadModule('/src/lib/query.ts')
  const browser = { identity: 'browser-alice-test', videoTrackPublications: new Map(), audioTrackPublications: new Map() }
  const { Room } = await vite.ssrLoadModule('\0offline-room')
  let room
  t.mock.method(Room.prototype, 'connect', async function () {
    room = this
    room.remoteParticipants.set(browser.identity, browser)
  })
  t.mock.method(liveApi, 'activeCall', async () => 'call')
  t.mock.method(liveApi, 'joinCall', async () => ({ callId: 'call', browserPod: 'browser-alice' }))
  const stop = t.mock.method(liveApi, 'stopBrowser', async () => {})
  const call = new BrowserCall(createQueryClient(), 'room', true, true, () => {})
  await call.connect()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const status = () => connectedStageStatus(call.getSnapshot())
  assert.equal(status(), 'Waiting for a browser stream.')
  assert.equal(call.getSnapshot().controlsBrowser, true)
  room.localParticipant.identity = 'bob'
  room.emit(RoomEvent.ParticipantConnected, browser)
  assert.equal(call.getSnapshot().controlsBrowser, false)
  browser.identity = 'browser-00000000-0000-0000-0000-000000000001'
  room.emit(RoomEvent.ParticipantConnected, browser)
  assert.equal(call.getSnapshot().controlsBrowser, false)
  room.localParticipant.identity = 'alice'
  room.emit(RoomEvent.ParticipantConnected, browser)
  assert.equal(call.getSnapshot().controlsBrowser, true)
  browser.identity = 'browser-alice-test'
  room.emit(RoomEvent.ParticipantConnected, browser)
  assert.equal(call.getSnapshot().browserOnline, true)
  await call.stopBrowser()
  assert.equal(status(), 'Stopping the shared browser…')
  assert.equal(call.getSnapshot().browserBusy, 'stop')
  await call.stopBrowser()
  assert.equal(stop.mock.callCount(), 1)
  t.mock.timers.tick(30_000)
  assert.equal(call.getSnapshot().browserBusy, null)
  assert.ok(call.getSnapshot().error.includes('still connected'))
  await call.stopBrowser()
  assert.equal(stop.mock.callCount(), 2)
  room.remoteParticipants.delete(browser.identity)
  room.emit(RoomEvent.ParticipantDisconnected, browser)
  assert.equal(call.getSnapshot().browserBusy, null)
  assert.equal(call.getSnapshot().browserOnline, false)
  assert.equal(call.getSnapshot().phase, 'connected')
  assert.equal(status(), 'No browser running.')
  t.mock.method(liveApi, 'startBrowser', async () => {})
  await call.startBrowser()
  assert.equal(status(), 'Starting the shared browser…')
  await call.stopBrowser()
  assert.equal(status(), 'No browser running.')
  t.mock.timers.tick(30_000)
  assert.equal(call.getSnapshot().error, '')
})
