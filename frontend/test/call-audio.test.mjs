import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RoomEvent } from 'livekit-client'
import { offlineCall } from './offline-call.mjs'

test('call audio', async t => {
  const { BrowserCall, liveApi, createQueryClient, Room } = await offlineCall(t)
  t.mock.method(liveApi, 'activeCall', async () => 'call')
  t.mock.method(liveApi, 'joinCall', async () => ({ callId: 'call' }))
  t.mock.method(liveApi, 'leaveCall', async () => {})
  const connect = t.mock.method(Room.prototype, 'connect')
  const call = new BrowserCall(createQueryClient(), 'room', () => {})
  await call.connect('join')
  const room = connect.mock.calls[0].this
  assert.equal(room.listenerCount(RoomEvent.ActiveSpeakersChanged), 1)

  await t.test('mute requests microphone release and unmute enables it again', async t => {
    assert.equal(room.options.publishDefaults.stopMicTrackOnMute, true)
    const mic = t.mock.method(room.localParticipant, 'setMicrophoneEnabled')
    assert.equal(call.getSnapshot().microphone, true)
    await call.toggleDevice('microphone')
    assert.equal(call.getSnapshot().microphone, false)
    await call.toggleDevice('microphone')
    assert.equal(call.getSnapshot().microphone, true)
    assert.deepEqual(mic.mock.calls.map(request => request.arguments[0]), [false, true])
  })

  await t.test('only audible remote microphones report speech and repeated speaker events keep the snapshot', () => {
    function add(identity) {
      const person = { identity, videoTrackPublications: new Map(), audioTrackPublications: new Map(), getTrackPublication() {}, isSpeaking: false }
      room.remoteParticipants.set(identity, person)
      return person
    }
    const browser = add('browser-alice-test')
    const viewer = add('00000000-0000-4000-8000-000000000002')
    const mic = { trackSid: 'mic', source: 'microphone', audioTrack: { setVolume() {} } }
    browser.audioTrackPublications.set('browser', { ...mic, trackSid: 'browser' })
    viewer.audioTrackPublications.set('mic', mic)
    viewer.audioTrackPublications.set('tab', { ...mic, trackSid: 'tab', source: 'screen_share_audio' })
    room.emit(RoomEvent.TrackSubscribed)
    const speak = (...people) => {
      for (const person of [room.localParticipant, browser, viewer]) person.isSpeaking = people.includes(person)
      room.emit(RoomEvent.ActiveSpeakersChanged, people)
    }
    const talking = () => call.getSnapshot().audio.filter(input => input.speaking).map(input => input.id)
    const quiet = call.getSnapshot()
    assert.equal(quiet.audio.find(input => input.voice).participantId, quiet.cameras[1].id)
    speak(room.localParticipant, browser)
    assert.equal(call.getSnapshot(), quiet)
    speak(viewer, browser)
    assert.deepEqual(talking(), ['mic'])
    const active = call.getSnapshot()
    assert.equal(active.cameras, quiet.cameras)
    speak(browser, viewer)
    assert.equal(call.getSnapshot(), active)
    mic.isMuted = true
    room.emit(RoomEvent.TrackMuted)
    speak(viewer)
    assert.deepEqual(talking(), [])
    mic.isMuted = false
    room.emit(RoomEvent.TrackUnmuted)
    assert.deepEqual(talking(), ['mic'])
    room.canPlaybackAudio = false
    room.emit(RoomEvent.AudioPlaybackStatusChanged)
    speak(viewer)
    assert.deepEqual(talking(), [])
    room.canPlaybackAudio = true
    room.emit(RoomEvent.AudioPlaybackStatusChanged)
    assert.deepEqual(talking(), ['mic'])
    speak()
    assert.deepEqual(talking(), [])
  })

  await call.leave()
  assert.equal(room.listenerCount(RoomEvent.ActiveSpeakersChanged), 0)
})
