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
    const me = this.localParticipant
    const track = source => ({ source, stop: () => stopped.add(source) })
    for (const source of ['microphone', 'screen_share'])
      me.trackPublications.set('TR_' + source, { source, track: track(source) })
    me.createTracks = async options => {
      assert.deepEqual(options, { video: true })
      await camera.promise
      return [track('camera')]
    }
    t.mock.method(me, 'publishTrack')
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
  assert.deepEqual(stopped, new Set(['microphone', 'screen_share']))
  assert.equal(disconnect.mock.callCount(), 1)
  assert.equal(leave.mock.callCount(), 1)
  const [id, callId, signal] = leave.mock.calls[0].arguments
  assert.deepEqual([id, callId], ['room', 'call'])
  room.emit(RoomEvent.Reconnected)
  camera.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(stopped.has('camera'))
  assert.equal(room.localParticipant.publishTrack.mock.callCount(), 0)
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

test('leaving during capture or publication never leaks tracks into a replacement call', async t => {
  const { BrowserCall, liveApi, createQueryClient, Room } = await offlineCall(t)
  t.mock.method(liveApi, 'activeCall', async () => 'call')
  t.mock.method(liveApi, 'joinCall', async () => ({ callId: 'call' }))
  t.mock.method(liveApi, 'leaveCall', async () => {})
  for (const stage of ['permission', 'publication']) await t.test(stage, async t => {
    const call = new BrowserCall(createQueryClient(), 'room', () => {})
    const pending = Promise.withResolvers()
    const tracks = []
    const publish = t.mock.fn(() => pending.promise)
    t.mock.method(Room.prototype, 'connect').mock.mockImplementationOnce(async function () {
      const me = this.localParticipant
      for (const method of ['createTracks', 'createScreenTracks']) {
        const create = me[method]
        me[method] = async options => {
          const created = await create(options)
          if (stage === 'permission') await pending.promise
          tracks.push(...created)
          return created
        }
      }
      const enableMic = me.setMicrophoneEnabled.bind(me)
      me.setMicrophoneEnabled = async enabled => {
        if (stage === 'permission') await pending.promise
        await enableMic(enabled)
        tracks.push(me.getTrackPublication('microphone').track)
      }
      me.publishTrack = publish
    })
    await call.connect('join')
    const sharing = call.toggleDevice('screen')
    await new Promise(resolve => setImmediate(resolve))
    call.leave()
    assert.equal(call.getSnapshot().phase, 'idle')
    if (stage === 'publication') {
      assert.equal(tracks.length, 4)
      assert.equal(publish.mock.callCount(), 3)
      assert.ok(tracks.every(track => track.stopped))
    }
    await call.connect('join')
    pending.resolve()
    await sharing
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(tracks.map(track => track.source).sort(), ['camera', 'microphone', 'screen_share', 'screen_share_audio'])
    assert.ok(tracks.every(track => track.stopped))
    if (stage === 'permission') assert.equal(publish.mock.callCount(), 0)
    assert.equal(call.connectedCallId, 'call')
    assert.equal(call.getSnapshot().camera, true)
    assert.equal(call.getSnapshot().microphone, true)
    assert.equal(call.getSnapshot().sharing, false)
    assert.equal(call.getSnapshot().error, '')
    call.leave()
  })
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
