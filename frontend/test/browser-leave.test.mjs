import assert from 'node:assert/strict'
import { test } from 'node:test'
import { onlineManager, QueryClient } from '@tanstack/react-query'
import { RoomEvent } from 'livekit-client'
import { offlineCall } from './offline-call.mjs'

test('leaving offline stops capture and removes the call before transport or server cleanup', async t => {
  const { BrowserCall, liveApi, createQueryClient, Room } = await offlineCall(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const client = createQueryClient()
  const call = new BrowserCall(client, 'room', () => {})
  const hang = Promise.withResolvers()
  const camera = Promise.withResolvers()
  const leave = t.mock.method(liveApi, 'leaveCall', () => hang.promise)
  const disconnect = t.mock.method(Room.prototype, 'disconnect', () => hang.promise)
  t.mock.method(client, 'invalidateQueries', () => hang.promise)
  t.mock.method(liveApi, 'activeCall', async () => 'call')
  const join = t.mock.method(liveApi, 'joinCall', async () => ({ callId: 'call' }))
  const stopped = new Set()
  const connect = t.mock.method(Room.prototype, 'connect', async function () {
    this.remoteParticipants.set('browser-alice-test', {
      identity: 'browser-alice-test', audioTrackPublications: new Map(),
      videoTrackPublications: new Map([['screen', { videoTrack: {} }]]),
    })
    const publish = name => this.localParticipant.trackPublications.set(name, { track: { stop: () => stopped.add(name) } })
    publish('microphone')
    publish('screen')
    this.localParticipant.setCameraEnabled = async () => {
      await camera.promise
      publish('camera')
    }
  })
  await call.connect('join')
  const room = connect.mock.calls[0].this
  assert.ok(call.getSnapshot().video)
  room.emit(RoomEvent.Reconnecting)
  call.leave()
  assert.equal(call.getSnapshot().phase, 'idle')
  assert.deepEqual(call.getSnapshot().cameras, [])
  assert.equal(call.getSnapshot().video, undefined)
  assert.equal(call.getSnapshot().browserOnline, false)
  assert.deepEqual(stopped, new Set(['microphone', 'screen']))
  assert.equal(disconnect.mock.callCount(), 1)
  assert.equal(leave.mock.callCount(), 1)
  const [id, callId, signal] = leave.mock.calls[0].arguments
  assert.deepEqual([id, callId], ['room', 'call'])
  room.emit(RoomEvent.Reconnected)
  camera.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(stopped.has('camera'))
  assert.equal(call.getSnapshot().phase, 'idle')

  const replacement = new BrowserCall(client, id, () => {})
  const joining = replacement.connect('join')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(join.mock.callCount(), 1)
  t.mock.timers.tick(10_000)
  await joining
  assert.equal(signal.aborted, true)
  assert.equal(replacement.connectedCallId, 'call')
  hang.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(replacement.connectedCallId, 'call')
  assert.equal(replacement.getSnapshot().error, '')
  assert.equal(leave.mock.callCount(), 1)
  replacement.leave()
})

test('an abandoned admission cannot send leave after another join to the same call', async t => {
  const { BrowserCall, liveApi, createQueryClient } = await offlineCall(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const call = new BrowserCall(createQueryClient(), 'room', () => {})
  const sent = Promise.withResolvers()
  const admission = Promise.withResolvers()
  t.mock.method(liveApi, 'activeCall', async () => 'call')
  const join = t.mock.method(liveApi, 'joinCall', async () => ({ callId: 'call' }))
  join.mock.mockImplementationOnce(() => {
    sent.resolve()
    return admission.promise
  })
  const leave = t.mock.method(liveApi, 'leaveCall', async () => {})
  const first = call.connect('join')
  await sent.promise
  call.leave()
  assert.equal(call.getSnapshot().phase, 'idle')
  const second = call.connect('join')
  t.mock.timers.tick(10_000)
  await second
  admission.resolve({ callId: 'call' })
  await first
  assert.equal(call.connectedCallId, 'call')
  assert.equal(call.getSnapshot().error, '')
  assert.equal(leave.mock.callCount(), 0)
  call.leave()
})

test('a cancelled start conflict never joins or replays a browser launch when connectivity returns', async t => {
  const { BrowserCall, liveApi, LiveApiError } = await offlineCall(t)
  const client = new QueryClient()
  const call = new BrowserCall(client, 'room', () => {})
  const response = Promise.withResolvers()
  const sent = Promise.withResolvers()
  const start = t.mock.method(liveApi, 'startCall', async () => {
    sent.resolve()
    return response.promise
  })
  const join = t.mock.method(liveApi, 'joinCall', async () => ({ callId: 'call' }))
  const browser = t.mock.method(liveApi, 'startBrowser', async () => {})
  const leave = t.mock.method(liveApi, 'leaveCall', async () => {})
  client.mount()
  t.after(() => {
    client.unmount()
    onlineManager.setOnline(true)
  })
  const first = call.connect('start')
  await sent.promise
  onlineManager.setOnline(false)
  call.leave()
  response.reject(new LiveApiError(409, 'conflict', 'Call exists'))
  await first
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(call.getSnapshot().phase, 'idle')
  assert.equal(call.getSnapshot().error, '')
  assert.equal(leave.mock.callCount(), 0)
  onlineManager.setOnline(true)
  assert.equal(join.mock.callCount(), 0)

  start.mock.mockImplementationOnce(async () => ({ callId: 'call' }))
  onlineManager.setOnline(false)
  await call.connect('start')
  assert.equal(client.isMutating(), 0)
  assert.equal(start.mock.callCount(), 2)
  assert.equal(browser.mock.callCount(), 1)
  const stop = t.mock.method(liveApi, 'stopBrowser', async () => {})
  const pending = call.stopBrowser()
  call.leave()
  assert.equal(client.isMutating(), 0)
  assert.equal(stop.mock.callCount(), 1)
  onlineManager.setOnline(true)
  await pending
  assert.equal(stop.mock.callCount(), 1)
  assert.equal(start.mock.callCount(), 2)
  assert.equal(browser.mock.callCount(), 1)
  assert.equal(call.getSnapshot().phase, 'idle')
  assert.equal(call.getSnapshot().browserCommand, 'idle')
})
