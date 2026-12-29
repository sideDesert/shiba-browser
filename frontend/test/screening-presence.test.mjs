import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RoomEvent } from 'livekit-client'
import { offlineCall } from './offline-call.mjs'

test('a publisher signals connection and video changes once, without echoing other viewers', async t => {
  const { BrowserCall, liveApi, createQueryClient, Room } = await offlineCall(t)
  const call = new BrowserCall(createQueryClient(), 'room', () => {})
  const changed = t.mock.method(liveApi, 'screeningChanged', async () => {})
  t.mock.method(liveApi, 'startCall', async () => ({ callId: 'call' }))
  t.mock.method(liveApi, 'startBrowser', async () => {})
  t.mock.method(liveApi, 'leaveCall', async () => {})
  const connect = t.mock.method(Room.prototype, 'connect')
  await call.connect('start')
  t.after(() => call.leave())
  const room = connect.mock.calls[0].this
  assert.deepEqual(changed.mock.calls.map(c => c.arguments), [['room', 'call']])
  const pod = { identity: 'browser-alice-test', videoTrackPublications: new Map(), audioTrackPublications: new Map() }
  room.remoteParticipants.set(pod.identity, pod)
  room.emit(RoomEvent.ParticipantConnected, pod)
  assert.equal(changed.mock.callCount(), 1)
  pod.videoTrackPublications.set('screen', { videoTrack: {} })
  room.emit(RoomEvent.TrackSubscribed)
  room.emit(RoomEvent.TrackSubscribed)
  assert.equal(changed.mock.callCount(), 2)
  pod.videoTrackPublications.clear()
  room.emit(RoomEvent.TrackMuted)
  assert.equal(changed.mock.callCount(), 3)
  room.remoteParticipants.clear()
  pod.identity = 'browser-bob-test'
  pod.videoTrackPublications.set('screen', { videoTrack: {} })
  room.remoteParticipants.set(pod.identity, pod)
  room.emit(RoomEvent.TrackSubscribed)
  assert.equal(changed.mock.callCount(), 3)
})
