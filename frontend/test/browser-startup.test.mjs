import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RoomEvent } from 'livekit-client'
import { offlineCall } from './offline-call.mjs'

test('startup checks only run for the waiting owner and never automatically restart a worker', async t => {
  const { BrowserCall, liveApi, LiveApiError, Room, createQueryClient } = await offlineCall(t)
  async function launch(t, start = async () => {}) {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const connect = t.mock.method(Room.prototype, 'connect')
    t.mock.method(liveApi, 'startCall', async () => ({ callId: 'call' }))
    t.mock.method(liveApi, 'leaveCall', async () => {})
    const request = t.mock.method(liveApi, 'startBrowser', start)
    const stop = t.mock.method(liveApi, 'stopBrowser', async () => {})
    const status = t.mock.method(liveApi, 'browserStartup', async () => ({ callId: 'call', terminal: false }))
    const call = new BrowserCall(createQueryClient(), 'room', () => {})
    await call.connect('start')
    const advance = ms => {
      t.mock.timers.tick(ms)
      return new Promise(resolve => setImmediate(resolve))
    }
    return { call, room: connect.mock.calls[0].this, status, request, stop, advance }
  }

  await t.test('Stop targets the accepted launch before publication', async t => {
    const attempt = 'dfe90f57-a148-41c2-95c2-c47ddc04bd07'
    const { call, stop } = await launch(t, async () => attempt)
    await call.stopBrowser()
    assert.deepEqual(stop.mock.calls[0].arguments, ['room', 'call', attempt])
    assert.equal(call.getSnapshot().browserCommand, 'idle')
  })

  await t.test('a failed profile check explains the failure and allows an explicit retry only', async t => {
    const { call, status, request, advance } = await launch(t)
    status.mock.mockImplementationOnce(async () => ({ callId: 'call', terminal: true, profileUnavailable: true }))
    await advance(6000)
    assert.ok(call.getSnapshot().error.includes('profile'))
    assert.equal(call.canRetryBrowser(), true)
    await advance(180000)
    assert.equal(request.mock.callCount(), 1)
    await call.startBrowser()
    assert.equal(request.mock.callCount(), 2)
  })

  for (const outcome of ['conflict', 'before', 'after']) {
    await t.test('a replacement remains controllable across Stop acknowledgement: ' + outcome, async t => {
      const { call, room, stop } = await launch(t)
      const publish = attempt => {
        const browser = { identity: 'browser-alice-' + attempt, videoTrackPublications: new Map(), audioTrackPublications: new Map() }
        room.remoteParticipants.clear()
        room.remoteParticipants.set(browser.identity, browser)
        room.emit(RoomEvent.ParticipantConnected, browser)
      }
      const first = 'dfe90f57-a148-41c2-95c2-c47ddc04bd07'
      const second = '64f70145-8efa-47e7-8a6b-366850614e34'
      publish(first)
      stop.mock.mockImplementationOnce(async () => {
        if (outcome !== 'after') publish(second)
        if (outcome === 'conflict') throw new LiveApiError(409, 'browser_changed', 'Browser changed.')
      })
      await call.stopBrowser()
      if (outcome === 'after') {
        assert.equal(call.getSnapshot().browserCommand, 'awaiting-departure')
        publish(second)
      }
      assert.deepEqual(stop.mock.calls[0].arguments, ['room', 'call', first])
      assert.equal(call.getSnapshot().browserCommand, 'idle')
      assert.equal(call.getSnapshot().error, outcome === 'conflict' ? 'Browser changed.' : '')
      await call.stopBrowser()
      assert.deepEqual(stop.mock.calls[1].arguments, ['room', 'call', second])
    })
  }

  await t.test('a failure after the former last check offers retry after reconnect', async t => {
    const { call, room, status, request, advance } = await launch(t)
    await advance(6000)
    await advance(12000)
    await advance(17000)
    assert.equal(status.mock.callCount(), 3)
    room.emit(RoomEvent.Reconnecting)
    await advance(20000)
    assert.equal(status.mock.callCount(), 3)
    room.emit(RoomEvent.Reconnected)
    status.mock.mockImplementation(async () => ({ callId: 'call', terminal: true }))
    await advance(25000)
    assert.equal(call.canRetryBrowser(), true)
    assert.equal(request.mock.callCount(), 1)
    await advance(180000)
    assert.equal(status.mock.callCount(), 4)
  })

  await t.test('hung probes time out and late failures cannot replace the current result', async t => {
    const { call, status, advance, stop } = await launch(t)
    const stale = Promise.withResolvers()
    status.mock.mockImplementationOnce(() => stale.promise)
    await advance(6000)
    const signal = status.mock.calls[0].arguments[2]
    await advance(10000)
    assert.equal(signal.aborted, true)
    status.mock.mockImplementation(async () => ({ callId: 'call', terminal: false, delayed: true }))
    await advance(2000)
    stale.resolve({ callId: 'call', terminal: true })
    await advance(0)
    assert.ok(call.getSnapshot().error.includes('Stop Browser'))
    assert.equal(call.canRetryBrowser(), false)
    assert.equal(stop.mock.callCount(), 0)
    await call.stopBrowser()
    await advance(180000)
    assert.equal(stop.mock.callCount(), 1)
    assert.equal(status.mock.callCount(), 2)
    assert.equal(call.getSnapshot().browserCommand, 'idle')
  })

  await t.test('only a confirmed failure after the grant lifetime enables retry', async t => {
    const { status, call, advance, request, stop } = await launch(t)
    status.mock.mockImplementation(async () => ({ callId: 'call', terminal: false, delayed: true }))
    for (const ms of [6000, 12000, 17000, 20000, 25000, 25000, 15000]) await advance(ms)
    assert.equal(status.mock.callCount(), 6)
    assert.equal(call.canRetryBrowser(), false)
    status.mock.mockImplementation(async () => ({ callId: 'call', terminal: true }))
    await advance(5000)
    assert.equal(call.canRetryBrowser(), true)
    assert.equal(request.mock.callCount(), 1)
    assert.equal(stop.mock.callCount(), 0)
    await advance(180000)
    assert.equal(status.mock.callCount(), 7)
  })

  await t.test('a delayed worker retains Stop after all checks and late publication restores control', async t => {
    const { call, room, status, stop, request, advance } = await launch(t)
    status.mock.mockImplementation(async () => ({ callId: 'call', terminal: false, delayed: true }))
    for (const ms of [6000, 12000, 17000, 20000, 25000, 25000, 20000, 30000, 25000, 180000]) await advance(ms)
    assert.equal(status.mock.callCount(), 8)
    assert.equal(call.getSnapshot().browserCommand, 'delayed')
    assert.equal(call.canRetryBrowser(), false)
    assert.equal(request.mock.callCount(), 1)
    assert.equal(stop.mock.callCount(), 0)
    const browser = { identity: 'browser-alice-test', videoTrackPublications: new Map(), audioTrackPublications: new Map() }
    room.remoteParticipants.set(browser.identity, browser)
    room.emit(RoomEvent.ParticipantConnected, browser)
    assert.equal(call.getSnapshot().browserCommand, 'idle')
    stop.mock.mockImplementationOnce(async () => { throw new LiveApiError(409, 'browser_busy', 'Busy') })
    await call.stopBrowser()
    assert.ok(call.getSnapshot().error.includes('Stop Browser'))
    assert.equal(call.canRetryBrowser(), false)
    await call.stopBrowser()
    assert.equal(stop.mock.callCount(), 2)
  })

  for (const mode of ['guest', 'owner', 'published', 'dormant']) {
    await t.test('rejoining with a worker in the admission: ' + mode, async t => {
      t.mock.timers.enable({ apis: ['setTimeout'] })
      const call = new BrowserCall(createQueryClient(), 'room', () => {})
      const credentials = { callId: 'call', browserPod: mode === 'guest' ? 'browser-bob' : 'browser-alice' }
      t.mock.method(Room.prototype, 'connect', async function () {
        if (mode !== 'published') return
        const browser = { identity: 'browser-alice-test', videoTrackPublications: new Map(), audioTrackPublications: new Map() }
        this.remoteParticipants.set(browser.identity, browser)
      })
      t.mock.method(liveApi, 'activeCall', async () => 'call')
      t.mock.method(liveApi, 'joinCall', async () => credentials)
      t.mock.method(liveApi, 'startCall', async () => credentials)
      const start = t.mock.method(liveApi, 'startBrowser', async () => {})
      const stop = t.mock.method(liveApi, 'stopBrowser', async () => {})
      const status = t.mock.method(liveApi, 'browserStartup', async () => ({ callId: 'call', terminal: true }))
      await call.connect(mode === 'dormant' ? 'start' : 'join')
      const waiting = mode === 'owner' || mode === 'dormant'
      assert.equal(call.getSnapshot().browserCommand, waiting ? 'awaiting-stream' : 'idle')
      t.mock.timers.tick(6000)
      await new Promise(resolve => setImmediate(resolve))
      assert.equal(status.mock.callCount(), Number(waiting))
      assert.equal(call.canRetryBrowser(), waiting)
      assert.equal(call.getSnapshot().browserOnline, mode === 'published')
      assert.equal(start.mock.callCount(), 0)
      assert.equal(stop.mock.callCount(), 0)
    })
  }

  await t.test('busy starts allow one explicit retry while a profile in another room stays protected', async t => {
    const { call, request, stop, status, advance } = await launch(t, async () => { throw new LiveApiError(409, 'browser_busy', 'Busy') })
    assert.equal(call.canRetryBrowser(), true)
    const pending = Promise.withResolvers()
    request.mock.mockImplementation(() => pending.promise)
    const first = call.startBrowser()
    await call.startBrowser()
    assert.equal(request.mock.callCount(), 2)
    assert.equal(call.canRetryBrowser(), false)
    pending.reject(new LiveApiError(409, 'browser_in_use', 'Stop it there first.'))
    await first
    assert.equal(call.canRetryBrowser(), false)
    assert.equal(call.getSnapshot().error, 'Stop it there first.')
    await advance(180000)
    assert.equal(status.mock.callCount(), 0)
    assert.equal(stop.mock.callCount(), 0)
  })
})
