import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DisconnectReason, RoomEvent } from 'livekit-client'
import { offlineCall } from './offline-call.mjs'

test('screening starts with one admission through cold and warm media connections', async t => {
  const { BrowserCall, liveApi, LiveApiError, createQueryClient, Room, ConnectionError } = await offlineCall(t)
  const credentials = { callId: 'call', url: 'wss://example.test', token: 'token' }
  function setup(t, fail) {
    const call = new BrowserCall(createQueryClient(), 'room', () => {})
    const admit = t.mock.method(liveApi, 'startCall', async () => credentials)
    const leave = t.mock.method(liveApi, 'leaveCall', async () => {})
    const start = t.mock.method(liveApi, 'startBrowser', async () => {})
    const disconnect = t.mock.method(Room.prototype, 'disconnect')
    const connect = t.mock.method(Room.prototype, 'connect', async function () {
      const error = fail()
      if (error) {
        this.emit(RoomEvent.Disconnected, DisconnectReason.UNKNOWN_REASON)
        throw error
      }
    })
    return { call, connect, disconnect, admit, start, leave }
  }
  for (const failure of [null, ConnectionError.timeout('signal'), ConnectionError.internal('could not establish PC connection')]) {
    await t.test(failure ? failure.message : 'warm', async t => {
      let cold = true
      const { call, connect, disconnect, admit, start, leave } = setup(t, () => {
        if (!cold) return
        cold = false
        return failure
      })
      const pending = call.connect('start')
      await call.connect('start')
      await pending
      t.after(() => call.leave())
      assert.equal(call.connectedCallId, 'call')
      assert.equal(call.getSnapshot().error, '')
      assert.equal(admit.mock.callCount(), 1)
      assert.equal(connect.mock.callCount(), failure ? 2 : 1)
      const room = connect.mock.calls[0].this
      for (const attempt of connect.mock.calls) {
        assert.equal(attempt.this, room)
        assert.deepEqual(attempt.arguments, [credentials.url, credentials.token])
      }
      assert.equal(room.listenerCount(RoomEvent.Disconnected), 1)
      assert.equal(start.mock.callCount(), 1)
      assert.deepEqual(start.mock.calls[0].arguments, ['room', 'call'])
      assert.equal(call.getSnapshot().browserCommand, 'awaiting-stream')
      const videoTrack = {}
      const pod = { identity: 'browser-alice-test', videoTrackPublications: new Map([['screen', { videoTrack }]]), audioTrackPublications: new Map() }
      room.remoteParticipants.set(pod.identity, pod)
      room.emit(RoomEvent.ParticipantConnected, pod)
      assert.equal(call.getSnapshot().browserCommand, 'idle')
      assert.equal(call.getSnapshot().video, videoTrack)
      assert.equal(leave.mock.callCount(), 0)
      await call.leave()
      assert.equal(disconnect.mock.callCount(), 1)
      assert.equal(leave.mock.callCount(), 1)
      assert.equal(room.listenerCount(RoomEvent.Disconnected), 0)
    })
  }
  for (const [error, attempts] of [[ConnectionError.websocket('offline'), 2], [ConnectionError.notAllowed('denied', 403), 1]]) {
    await t.test(error.message, async t => {
      const { call, connect, disconnect, admit, start, leave } = setup(t, () => error)
      await call.connect('start')
      assert.equal(call.getSnapshot().phase, 'idle')
      assert.ok(call.getSnapshot().error.includes('LiveKit'))
      assert.equal(admit.mock.callCount(), 1)
      assert.equal(connect.mock.callCount(), attempts)
      assert.equal(disconnect.mock.callCount(), 1)
      assert.equal(start.mock.callCount(), 0)
      assert.equal(leave.mock.callCount(), 1)
    })
  }
  await t.test('admission failures surface without creating a media session', async t => {
    const { call, connect, admit, start, leave } = setup(t, () => {})
    admit.mock.mockImplementationOnce(async () => { throw new LiveApiError(503, 'sfu_unavailable', 'SFU unavailable') })
    await call.connect('start')
    assert.equal(call.getSnapshot().error, 'SFU unavailable')
    assert.equal(admit.mock.callCount(), 1)
    assert.equal(connect.mock.callCount(), 0)
    assert.equal(start.mock.callCount(), 0)
    assert.equal(leave.mock.callCount(), 0)
  })
  await t.test('cancel during backoff releases the admission and never starts a browser', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { call, connect, disconnect, start, leave } = setup(t, () => ConnectionError.serverUnreachable('network'))
    const pending = call.connect('start')
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(connect.mock.callCount(), 1)
    assert.equal(call.getSnapshot().phase, 'connecting')
    await call.leave()
    await pending
    t.mock.timers.tick(30_000)
    assert.equal(connect.mock.callCount(), 1)
    assert.equal(disconnect.mock.callCount(), 1)
    assert.equal(start.mock.callCount(), 0)
    assert.equal(leave.mock.callCount(), 1)
    assert.equal(call.getSnapshot().phase, 'idle')
    assert.equal(call.getSnapshot().error, '')
  })
  await t.test('a late media connection cannot revive a cancelled screening', async t => {
    const { call, connect, disconnect, start, leave } = setup(t, () => {})
    const retry = Promise.withResolvers()
    const ready = Promise.withResolvers()
    connect.mock.mockImplementationOnce(async () => { throw ConnectionError.timeout('signal') })
    connect.mock.mockImplementationOnce(() => {
      retry.resolve()
      return ready.promise
    }, 1)
    const pending = call.connect('start')
    await retry.promise
    await call.leave()
    ready.resolve()
    await pending
    assert.equal(connect.mock.callCount(), 2)
    assert.equal(disconnect.mock.callCount(), 1)
    assert.equal(start.mock.callCount(), 0)
    assert.equal(leave.mock.callCount(), 1)
    assert.equal(call.getSnapshot().phase, 'idle')
  })
})

test('shared browser failures leave the media call usable', async t => {
  const { BrowserCall, liveApi, LiveApiError, createQueryClient, Room } = await offlineCall(t)
  async function setup(t) {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const call = new BrowserCall(createQueryClient(), 'room', () => {})
    const connect = t.mock.method(Room.prototype, 'connect')
    t.mock.method(liveApi, 'startCall', async () => ({ callId: 'call' }))
    t.mock.method(liveApi, 'leaveCall', async () => {})
    const start = t.mock.method(liveApi, 'startBrowser', async () => {})
    const stop = t.mock.method(liveApi, 'stopBrowser', async () => {})
    const status = t.mock.method(liveApi, 'browserStartup', async () => ({ callId: 'call', terminal: false }))
    await call.connect('start')
    const room = connect.mock.calls[0].this
    function add(identity, videoTrack) {
      const participant = { identity, videoTrackPublications: new Map(), audioTrackPublications: new Map(), getTrackPublication() {} }
      if (videoTrack) participant.videoTrackPublications.set('screen', { videoTrack, source: 'screen_share' })
      room.remoteParticipants.set(identity, participant)
      room.emit(RoomEvent.ParticipantConnected, participant)
      return participant
    }
    async function drop(person) {
      room.remoteParticipants.delete(person.identity)
      room.emit(RoomEvent.ParticipantDisconnected, person)
      await Promise.resolve()
    }
    return { call, room, add, drop, start, stop, status }
  }

  const settle = () => new Promise(resolve => setImmediate(resolve))
  await t.test('a terminal launch unlocks retry early and a late publisher clears the failure', async t => {
    const { call, status, add, stop } = await setup(t)
    status.mock.mockImplementationOnce(async () => ({ callId: 'call', terminal: true }))
    t.mock.timers.tick(6_000)
    await settle()
    assert.equal(call.connectedCallId, 'call')
    assert.equal(call.getSnapshot().browserCommand, 'idle')
    assert.ok(call.getSnapshot().error.includes('did not connect'))
    assert.equal(stop.mock.callCount(), 0)
    add('browser-alice-worker', {})
    add('input-browser-alice-worker')
    t.mock.timers.tick(180_000)
    assert.equal(call.getSnapshot().error, '')
    assert.equal(status.mock.callCount(), 1)
  })

  await t.test('a transient check failure can still be followed by a terminal result', async t => {
    const { call, status, start } = await setup(t)
    status.mock.mockImplementationOnce(async () => { throw new Error('offline') })
    status.mock.mockImplementationOnce(async () => ({ callId: 'call', terminal: true }), 1)
    t.mock.timers.tick(6_000)
    await settle()
    assert.equal(call.getSnapshot().browserCommand, 'awaiting-stream')
    assert.equal(call.canRetryBrowser(), false)
    t.mock.timers.tick(12_000)
    await settle()
    assert.equal(call.getSnapshot().browserCommand, 'idle')
    assert.equal(call.canRetryBrowser(), true)
    await call.startBrowser()
    assert.equal(call.canRetryBrowser(), false)
    assert.equal(start.mock.callCount(), 2)
    assert.equal(call.getSnapshot().error, '')
  })

  await t.test('unconfirmed failure or another call does not shorten the original startup deadline', async t => {
    const { call, status } = await setup(t)
    status.mock.mockImplementationOnce(async () => ({ callId: 'other', terminal: true }))
    for (const ms of [6000, 12000, 17000, 20000, 25000, 25000, 20000, 30000, 24999]) {
      t.mock.timers.tick(ms)
      await settle()
    }
    assert.equal(status.mock.callCount(), 8)
    assert.equal(call.getSnapshot().browserCommand, 'awaiting-stream')
    assert.equal(call.getSnapshot().error, '')
    t.mock.timers.tick(1)
    assert.ok(call.getSnapshot().error.includes('did not connect'))
  })
  for (const change of ['published', 'restart', 'leave', 'reconnect']) {
    await t.test('obsolete launch check is cancelled on ' + change, async t => {
      const { call, room, status, add } = await setup(t)
      const pending = Promise.withResolvers()
      status.mock.mockImplementationOnce(() => pending.promise)
      t.mock.timers.tick(6_000)
      const [id, callId, signal] = status.mock.calls[0].arguments
      assert.deepEqual([id, callId], ['room', 'call'])
      assert.equal(signal.aborted, false)
      if (change === 'published') {
        add('browser-alice-worker', {})
        add('input-browser-alice-worker')
      } else if (change === 'restart') {
        await call.stopBrowser()
        await call.startBrowser()
      } else if (change === 'leave') await call.leave()
      else room.emit(RoomEvent.Reconnecting)
      assert.equal(signal.aborted, true)
      pending.resolve({ callId: 'call', terminal: true })
      await settle()
      if (change === 'restart') assert.equal(call.getSnapshot().browserCommand, 'awaiting-stream')
      else {
        t.mock.timers.tick(35_000)
        assert.equal(status.mock.callCount(), 1)
      }
      assert.equal(call.getSnapshot().error, '')
    })
  }

  await t.test('publisher presence and an unrelated screen share cannot mask missing browser video', async t => {
    const { call, room, add, stop } = await setup(t)
    const share = {}
    add('00000000-0000-4000-8000-000000000002', share)
    const browser = add('browser-alice-worker')
    add('input-' + browser.identity)
    assert.equal(call.getSnapshot().video, share)
    for (let i = 0; i < 5; i++) {
      assert.equal(call.getSnapshot().error, '')
      room.emit(RoomEvent.AudioPlaybackStatusChanged)
      t.mock.timers.tick(5_000)
    }
    assert.ok(call.getSnapshot().error.includes('video'))
    assert.equal(call.connectedCallId, 'call')
    assert.equal(stop.mock.callCount(), 0)
    const videoTrack = {}
    browser.videoTrackPublications.set('screen', { videoTrack })
    room.emit(RoomEvent.TrackSubscribed)
    assert.equal(call.getSnapshot().video, videoTrack)
    assert.equal(call.getSnapshot().error, '')
  })

  await t.test('only the owner needs the matching input worker and late recovery clears the warning', async t => {
    const { call, add, drop } = await setup(t)
    const video = {}
    const browser = add('browser-alice-worker', video)
    add('input-browser-alice-old')
    t.mock.timers.tick(24_999)
    assert.equal(call.getSnapshot().error, '')
    t.mock.timers.tick(1)
    assert.ok(call.getSnapshot().error.includes('controls'))
    assert.equal(call.getSnapshot().video, video)
    const input = add('input-' + browser.identity)
    assert.equal(call.getSnapshot().browserInputIdentity, input.identity)
    assert.equal(call.getSnapshot().error, '')
    await drop(input)
    t.mock.timers.tick(5_999)
    assert.equal(call.getSnapshot().error, '')
    const replacement = add(input.identity)
    t.mock.timers.tick(6_000)
    assert.equal(call.getSnapshot().error, '')
    await drop(replacement)
    t.mock.timers.tick(6_000)
    assert.ok(call.getSnapshot().error.includes('controls'))
    add(input.identity)
    assert.equal(call.getSnapshot().error, '')
  })

  await t.test('viewers need no input worker and a normal owner stop is silent for them', async t => {
    const { call, add, drop } = await setup(t)
    const browser = add('browser-bob-worker', {})
    t.mock.timers.tick(180_000)
    assert.equal(call.getSnapshot().controlsBrowser, false)
    assert.equal(call.getSnapshot().error, '')
    await drop(browser)
    t.mock.timers.tick(180_000)
    assert.equal(call.getSnapshot().error, '')
  })

  await t.test('unexpected publisher departure is visible and a new start can recover without readmission', async t => {
    const { call, add, drop, start, stop } = await setup(t)
    const browser = add('browser-alice-worker', {})
    add('input-' + browser.identity)
    await drop(browser)
    t.mock.timers.tick(3_000)
    assert.ok(call.getSnapshot().error.includes('browser disconnected'))
    assert.equal(call.canRetryBrowser(), true)
    assert.equal(call.connectedCallId, 'call')
    assert.equal(stop.mock.callCount(), 0)
    await call.startBrowser()
    assert.equal(start.mock.callCount(), 2)
    const next = add('browser-alice-next', {})
    add('input-' + next.identity)
    t.mock.timers.tick(180_000)
    assert.equal(call.getSnapshot().error, '')
    assert.equal(call.getSnapshot().browserInputIdentity, 'input-' + next.identity)
  })

  await t.test('an occupied worker after publisher loss gives the owner a stop path without readmission', async t => {
    const { call, start, stop, add, drop } = await setup(t)
    const browser = add('browser-alice-worker', {})
    await drop(browser)
    t.mock.timers.tick(3000)
    start.mock.mockImplementationOnce(async () => { throw new LiveApiError(409, 'browser_exists', 'active') })
    await call.startBrowser()
    assert.ok(call.getSnapshot().error.includes('Stop Browser'))
    assert.equal(call.canRetryBrowser(), false)
    assert.equal(call.getSnapshot().browserCommand, 'awaiting-stream')
    assert.equal(stop.mock.callCount(), 0)
    await call.stopBrowser()
    assert.equal(stop.mock.callCount(), 1)
    assert.equal(call.getSnapshot().error, '')
    await call.startBrowser()
    add('browser-alice-new', {})
    assert.equal(call.getSnapshot().browserOnline, true)
    assert.equal(call.connectedCallId, 'call')
  })

  await t.test('a returning input helper rejects old field snapshots and stale send failures', async t => {
    const { call, room, add, drop } = await setup(t)
    const browser = add('browser-alice-worker', {})
    const old = add('input-' + browser.identity)
    const fields = new TextEncoder().encode(JSON.stringify({ width: 10, height: 10, fields: [[0, 0, 10, 10]] }))
    const send = person => room.emit(RoomEvent.DataReceived, fields, person, 0, 'shiba.editable-fields')
    const editable = () => call.isEditableBrowserPoint({ x: 0.5, y: 0.5 })
    send(old)
    assert.equal(editable(), true)
    const pending = Promise.withResolvers()
    room.localParticipant.publishData = t.mock.fn(() => pending.promise)
    const key = { type: 'key_press', data: { key: 'x', mod: [] } }
    const first = call.sendBrowserInput(key)
    await drop(old)
    await call.sendBrowserInput(key)
    const current = add(old.identity)
    assert.equal(editable(), false)
    send(old)
    assert.equal(editable(), false)
    pending.reject(new Error('old packet'))
    await first
    assert.equal(call.getSnapshot().error, '')
    assert.equal(room.localParticipant.publishData.mock.callCount(), 1)
    room.localParticipant.sid = 'owner'
    current.sid = 'first'
    send(current)
    assert.equal(editable(), true)
    const publish = room.localParticipant.publishData = t.mock.fn(async () => {})
    await call.sendBrowserInput(key)
    assert.equal(publish.mock.calls[0].arguments[1].topic, 'shiba.input.owner.first')
    current.sid = 'second'
    assert.equal(editable(), false)
    await call.sendBrowserInput(key)
    assert.equal(publish.mock.calls[1].arguments[1].topic, 'shiba.input.owner.second')
    send(current)
    room.emit(RoomEvent.Reconnecting)
    room.emit(RoomEvent.Reconnected)
    assert.equal(editable(), false)
  })

  await t.test('reconnect, explicit stop and leave cancel obsolete stream deadlines', async t => {
    const { call, room, add, drop } = await setup(t)
    const browser = add('browser-alice-worker')
    room.emit(RoomEvent.Reconnecting)
    t.mock.timers.tick(180_000)
    assert.equal(call.getSnapshot().error, '')
    room.emit(RoomEvent.Reconnected)
    await call.stopBrowser()
    await drop(browser)
    t.mock.timers.tick(180_000)
    assert.equal(call.getSnapshot().error, '')
    await call.startBrowser()
    add('browser-alice-next', {})
    await call.leave()
    t.mock.timers.tick(180_000)
    assert.equal(call.getSnapshot().phase, 'idle')
    assert.equal(call.getSnapshot().error, '')
  })
})

test('stopping stays pending until the shared browser leaves LiveKit', async t => {
  const { BrowserCall, connectedStageStatus, liveApi, createQueryClient, Room } = await offlineCall(t)
  const browser = { identity: 'browser-alice-test', videoTrackPublications: new Map(), audioTrackPublications: new Map() }
  let room
  t.mock.method(Room.prototype, 'connect', async function () {
    room = this
    room.remoteParticipants.set(browser.identity, browser)
  })
  const active = t.mock.method(liveApi, 'activeCall', async () => 'call')
  const join = t.mock.method(liveApi, 'joinCall', async () => ({ callId: 'call', browserPod: 'browser-alice' }))
  const stop = t.mock.method(liveApi, 'stopBrowser', async () => {})
  t.mock.method(liveApi, 'browserStartup', async () => ({ callId: 'call', terminal: false }))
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
  t.mock.timers.enable({ apis: ['setTimeout'] })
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
