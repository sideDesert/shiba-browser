import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DisconnectReason, RoomEvent } from 'livekit-client'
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
        export const DisconnectReason = ${JSON.stringify(DisconnectReason)}
        export const Track = { Source: { Microphone: 'microphone' } }
        export class Room extends EventEmitter {
          remoteParticipants = new Map()
          localParticipant = { identity: 'alice', getTrackPublication() {} }
          async connect() {}
          async disconnect() {}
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
  const active = t.mock.method(liveApi, 'activeCall', async () => 'call')
  const join = t.mock.method(liveApi, 'joinCall', async () => ({ callId: 'call', browserPod: 'browser-alice' }))
  const stop = t.mock.method(liveApi, 'stopBrowser', async () => {})
  const sounds = []
  const call = new BrowserCall(createQueryClient(), 'room', event => sounds.push(event))
  const guest = new BrowserCall(createQueryClient(), 'room', () => {})
  await guest.connect('join')
  assert.equal(guest.getSnapshot().phase, 'connected')
  assert.equal(active.mock.callCount(), 1)
  await t.test('a missed departure cannot turn an admin join into a new call', async t => {
    active.mock.mockImplementationOnce(async () => null)
    const start = t.mock.method(liveApi, 'startCall', async () => assert.fail('unexpected start'))
    const before = join.mock.callCount()
    await call.connect('join')
    assert.equal(call.getSnapshot().phase, 'idle')
    assert.equal(call.getSnapshot().error, '')
    assert.equal(join.mock.callCount(), before)
    assert.equal(start.mock.callCount(), 0)
  })
  await t.test('a stale invite cannot start or join a replacement call', async t => {
    const before = join.mock.callCount()
    const leave = t.mock.method(liveApi, 'leaveCall', async () => {})
    await call.connect('join', 'previous')
    assert.equal(call.getSnapshot().phase, 'idle')
    assert.equal(call.getSnapshot().error, 'This call invitation has expired.')
    assert.equal(join.mock.callCount(), before)
    join.mock.mockImplementationOnce(async () => ({ callId: 'replacement' }))
    await call.connect('join', 'call')
    assert.equal(call.getSnapshot().phase, 'idle')
    assert.equal(call.getSnapshot().error, 'This call invitation has expired.')
    assert.deepEqual(leave.mock.calls[0].arguments, ['room', 'replacement'])
    assert.equal(guest.connectedCallId, 'call')
  })
  await t.test('a replacement tab retains the admission when the old tab disconnects', async t => {
    const leave = t.mock.method(liveApi, 'leaveCall', async () => {})
    room.emit(RoomEvent.Disconnected, DisconnectReason.DUPLICATE_IDENTITY)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(leave.mock.callCount(), 0)
    assert.equal(guest.getSnapshot().phase, 'idle')
  })
  await t.test('late admission is cleaned up before another join can start', async t => {
    const cancelled = new BrowserCall(createQueryClient(), 'room', () => {})
    const sent = Promise.withResolvers()
    const admission = Promise.withResolvers()
    const departure = Promise.withResolvers()
    join.mock.mockImplementationOnce(() => {
      sent.resolve()
      return admission.promise
    })
    const leave = t.mock.method(liveApi, 'leaveCall', () => departure.promise)
    const connecting = cancelled.connect('join')
    await sent.promise
    const leaving = cancelled.leave()
    admission.resolve({ callId: 'late' })
    await new Promise(resolve => setImmediate(resolve))
    const joins = join.mock.callCount()
    await cancelled.connect('join')
    assert.equal(join.mock.callCount(), joins)
    assert.equal(cancelled.getSnapshot().phase, 'leaving')
    assert.equal(leave.mock.callCount(), 1)
    departure.resolve()
    await Promise.all([connecting, leaving])
    assert.equal(cancelled.getSnapshot().phase, 'idle')
  })
  await call.connect()
  await t.test('device transitions serialize per device and recover after failure', async () => {
    const me = room.localParticipant
    const camera = Promise.withResolvers()
    const requests = []
    me.isCameraEnabled = me.isMicrophoneEnabled = false
    me.setCameraEnabled = async enabled => {
      requests.push(enabled)
      await camera.promise
      me.isCameraEnabled = enabled
    }
    me.setMicrophoneEnabled = async enabled => { me.isMicrophoneEnabled = enabled }
    const pending = call.toggleDevice('camera')
    await call.toggleDevice('camera')
    await call.toggleDevice('microphone')
    assert.equal(call.getSnapshot().microphone, true)
    assert.deepEqual(requests, [true])
    camera.reject(new Error('denied'))
    await pending
    assert.ok(call.getSnapshot().error.includes('camera'))
    me.setCameraEnabled = async enabled => { me.isCameraEnabled = enabled }
    await call.toggleDevice('camera')
    assert.equal(call.getSnapshot().camera, true)
    assert.equal(call.getSnapshot().error, '')
  })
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
  browser.videoTrackPublications.set('screen', { videoTrack: {} })
  room.emit(RoomEvent.TrackSubscribed)
  assert.equal(call.getSnapshot().browserInputIdentity, undefined)
  const input = { ...browser, identity: 'input-' + browser.identity, videoTrackPublications: new Map(), audioTrackPublications: new Map() }
  room.remoteParticipants.set(input.identity, input)
  room.emit(RoomEvent.ParticipantConnected, input)
  assert.equal(call.getSnapshot().browserInputIdentity, input.identity)
  await t.test('a replacement microphone never doubles voice or silences separate screening audio', () => {
    const viewer = { ...input, identity: '00000000-0000-4000-8000-000000000002',
      audioTrackPublications: new Map(), getTrackPublication() {} }
    const publication = (trackSid, source = 'microphone') => ({ trackSid, source, audioTrack: { setVolume() {} } })
    room.remoteParticipants.set(viewer.identity, viewer)
    browser.audioTrackPublications.set('browser', publication('browser'))
    viewer.audioTrackPublications.set('first', publication('first'))
    viewer.audioTrackPublications.set('shared', publication('shared', 'screen_share_audio'))
    const replacement = publication('second')
    viewer.audioTrackPublications.set('second', { ...replacement, audioTrack: undefined })
    const routes = () => {
      room.emit(RoomEvent.TrackSubscribed)
      return call.getSnapshot().audio.map(({ id, voice }) => [id, voice]).sort()
    }
    assert.deepEqual(routes(), [['browser', false], ['first', true], ['shared', false]])
    viewer.audioTrackPublications.set('second', replacement)
    assert.deepEqual(routes(), [['browser', false], ['second', true], ['shared', false]])
    replacement.isMuted = true
    assert.deepEqual(routes(), [['browser', false], ['shared', false]])
    viewer.audioTrackPublications.delete('first')
    replacement.isMuted = false
    assert.deepEqual(routes(), [['browser', false], ['second', true], ['shared', false]])
    room.remoteParticipants.delete(viewer.identity)
    browser.audioTrackPublications.clear()
    assert.deepEqual(routes(), [])
  })
  await t.test('full LiveKit restarts keep the stage mounted and resume the current stream without readmission', async t => {
    const viewer = { ...input, identity: '00000000-0000-4000-8000-000000000002', getTrackPublication() {} }
    room.remoteParticipants.set(viewer.identity, viewer)
    room.emit(RoomEvent.ParticipantConnected, viewer)
    assert.deepEqual(sounds, ['join'])
    const joins = join.mock.callCount()
    const leave = t.mock.method(liveApi, 'leaveCall', async () => {})
    const publish = room.localParticipant.publishData = t.mock.fn(async () => {})
    const action = { type: 'key_press', data: { key: 'x', mod: [] } }
    const states = []
    const unsubscribe = call.subscribe(() => states.push(call.getSnapshot()))
    for (let i = 0; i < 2; i++) {
      for (const person of [browser, input, viewer]) {
        room.remoteParticipants.delete(person.identity)
        room.emit(RoomEvent.TrackUnsubscribed)
        room.emit(RoomEvent.ParticipantDisconnected, person)
      }
      room.emit(RoomEvent.Reconnecting)
      room.emit(RoomEvent.AudioPlaybackStatusChanged)
      await Promise.resolve()
      assert.equal(call.getSnapshot().phase, 'reconnecting')
      await call.sendBrowserInput(action)
      assert.equal(publish.mock.callCount(), i)
      const videoTrack = {}
      browser.videoTrackPublications.set('screen', { videoTrack })
      for (const person of [browser, input, viewer]) room.remoteParticipants.set(person.identity, person)
      room.emit(RoomEvent.Reconnected)
      room.emit(RoomEvent.ParticipantConnected, viewer)
      assert.equal(call.getSnapshot().phase, 'connected')
      assert.equal(call.getSnapshot().video, videoTrack)
      await call.sendBrowserInput(action)
      assert.equal(publish.mock.callCount(), i + 1)
    }
    unsubscribe()
    assert.ok(states.every(state => state.browserOnline), 'stage collapsed during restart')
    assert.equal(join.mock.callCount(), joins)
    assert.equal(leave.mock.callCount(), 0)
    assert.deepEqual(sounds, ['join'])
    room.remoteParticipants.delete(viewer.identity)
    room.emit(RoomEvent.TrackUnsubscribed)
    room.emit(RoomEvent.ParticipantDisconnected, viewer)
    await Promise.resolve()
    assert.deepEqual(sounds, ['join', 'leave'])
  })
  room.remoteParticipants.delete(input.identity)
  browser.videoTrackPublications.clear()
  room.emit(RoomEvent.ParticipantDisconnected, input)
  await Promise.resolve()
  assert.equal(call.getSnapshot().browserInputIdentity, undefined)
  await call.stopBrowser()
  assert.equal(status(), 'Stopping the shared browser…')
  assert.equal(call.getSnapshot().browserCommand, 'awaiting-departure')
  await call.stopBrowser()
  assert.equal(stop.mock.callCount(), 1)
  t.mock.timers.tick(30_000)
  assert.equal(call.getSnapshot().browserCommand, 'idle')
  assert.ok(call.getSnapshot().error.includes('still connected'))
  await call.stopBrowser()
  assert.equal(stop.mock.callCount(), 2)
  room.remoteParticipants.delete(browser.identity)
  room.emit(RoomEvent.ParticipantDisconnected, browser)
  await Promise.resolve()
  assert.equal(call.getSnapshot().browserCommand, 'idle')
  assert.equal(call.getSnapshot().browserOnline, false)
  assert.equal(call.getSnapshot().phase, 'connected')
  assert.equal(status(), 'No browser running.')
  const start = t.mock.method(liveApi, 'startBrowser', async () => {})
  await call.startBrowser()
  assert.equal(status(), 'Starting the shared browser…')
  await call.stopBrowser()
  assert.equal(status(), 'No browser running.')
  t.mock.timers.tick(30_000)
  assert.equal(call.getSnapshot().error, '')

  start.mock.mockImplementationOnce(async () => {
    room.remoteParticipants.set(browser.identity, browser)
    room.emit(RoomEvent.ParticipantConnected, browser)
    assert.equal(call.getSnapshot().browserCommand, 'starting')
    await call.stopBrowser()
    assert.equal(stop.mock.callCount(), 3)
  })
  await call.startBrowser()
  assert.equal(call.getSnapshot().error, '')
  assert.equal(call.getSnapshot().browserCommand, 'idle')
  assert.equal(status(), 'Waiting for a browser stream.')
  stop.mock.mockImplementationOnce(async () => {
    room.remoteParticipants.clear()
    room.emit(RoomEvent.ParticipantDisconnected, browser)
    assert.equal(call.getSnapshot().browserCommand, 'stopping')
  })
  await call.stopBrowser()
  assert.equal(call.getSnapshot().browserCommand, 'idle')
  t.mock.timers.tick(30_000)
  assert.equal(call.getSnapshot().error, '')
  assert.equal(status(), 'No browser running.')

  await call.startBrowser()
  t.mock.timers.tick(60_000)
  assert.equal(call.getSnapshot().browserCommand, 'awaiting-stream')
  t.mock.timers.tick(120_000)
  assert.equal(call.getSnapshot().browserCommand, 'idle')
  assert.ok(call.getSnapshot().error.includes('did not connect'))

  const recorder = { ...browser, identity: 'recorder' }
  room.remoteParticipants.set(recorder.identity, recorder)
  room.emit(RoomEvent.ParticipantConnected, recorder)
  assert.equal(call.getSnapshot().cameras.length, 1)

  const pending = Promise.withResolvers()
  start.mock.mockImplementationOnce(() => pending.promise)
  const launching = call.startBrowser()
  t.mock.method(liveApi, 'leaveCall', async () => {})
  await call.leave()
  pending.resolve()
  await launching
  assert.equal(call.getSnapshot().browserCommand, 'idle')
})
