import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RoomEvent } from 'livekit-client'
import { offlineCall } from './offline-call.mjs'

test('the active stage checks the current helper and presented frames independently', async t => {
  const { BrowserCall, liveApi, Room, createQueryClient } = await offlineCall(t)
  const encode = text => new TextEncoder().encode(text)
  const key = { type: 'key_press', data: { key: 'x', mod: [] } }
  async function setup(t, owner = true) {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
    const tick = ms => t.mock.timers.tick(ms)
    const call = new BrowserCall(createQueryClient(), 'room', () => {})
    const connect = t.mock.method(Room.prototype, 'connect')
    t.mock.method(liveApi, 'activeCall', async () => null)
    t.mock.method(liveApi, 'startCall', async () => ({ callId: 'call' }))
    t.mock.method(liveApi, 'leaveCall', async () => {})
    await call.connect()
    const room = connect.mock.calls[0].this
    const messages = []
    room.localParticipant.sid = 'OWNER'
    room.localParticipant.publishData = async (payload, opts) => messages.push({ text: new TextDecoder().decode(payload), ...opts })
    const add = (identity, sid, video = false) => {
      const person = { identity, sid, videoTrackPublications: new Map(), audioTrackPublications: new Map() }
      if (video) person.videoTrackPublications.set('v', { videoTrack: {} })
      room.remoteParticipants.set(identity, person)
      room.emit(RoomEvent.ParticipantConnected, person)
      return person
    }
    const browser = add('browser-' + (owner ? 'alice' : 'other') + '-test', 'PUBLISHER', true)
    const helper = add('input-' + browser.identity, 'HELPER')
    const issues = []
    let observe
    globalThis.document = Object.assign(new EventTarget(), { hidden: false })
    globalThis.IntersectionObserver = class {
      constructor(cb) { observe = isIntersecting => cb([{ isIntersecting }]) }
      observe() { observe(true) }
      disconnect() {}
    }
    const quality = { totalVideoFrames: 0, droppedVideoFrames: 0 }
    const watch = () => call.watchBrowserHealth({ getVideoPlaybackQuality: () => quality }, issue => issues.push(issue))
    const stop = watch()
    t.after(async () => {
      stop()
      delete globalThis.document
      delete globalThis.IntersectionObserver
      await call.leave()
    })
    const visibility = hidden => {
      document.hidden = hidden
      document.dispatchEvent(new Event('visibilitychange'))
    }
    const echo = (msg, from = helper, payload = msg.text + ':41000') =>
      room.emit(RoomEvent.DataReceived, encode(payload), from, 0, msg.topic)
    return { call, tick, messages, echo, issues, visibility, helper, browser, stop, watch, add, quality, observe }
  }

  await t.test('one bounded check per burst, no idle network loop, stale echoes cannot clear a warning', async t => {
    const { call, tick, messages, echo, issues, browser } = await setup(t)
    const first = messages[0]
    assert.deepEqual(first.destinationIdentities, ['input-browser-alice-test'])
    assert.equal(first.topic, 'shiba.health.OWNER.HELPER')
    assert.equal(first.text.length, 16)
    assert.ok(Array.from(first.text).every(c => '0123456789abcdef'.includes(c)))
    echo(first)
    tick(60000)
    assert.equal(messages.length, 1)
    for (let i = 0; i < 10; i++) await call.sendBrowserInput(key)
    assert.equal(messages.length, 11)
    const event = JSON.parse(messages[1].text)
    assert.ok(Number.isInteger(event.expiresMs) && event.expiresMs >= 44000)
    tick(750)
    assert.equal(messages.length, 12)
    const probe = messages.at(-1)
    echo(probe, browser)
    echo({ ...probe, topic: 'shiba.health.OWNER.OLD' })
    echo(probe, undefined, probe.text + ':NaN')
    tick(2000)
    echo(probe)
    tick(2000)
    tick(1999)
    assert.deepEqual(issues, [])
    tick(1)
    assert.deepEqual(issues, ['input'])
    echo(messages.at(-1))
    assert.deepEqual(issues, ['input', ''])
    assert.equal(messages.filter(m => m.topic.startsWith('shiba.input.')).length, 10)
    assert.equal(call.connectedCallId, 'call')
  })

  await t.test('a pending stop and departure block late inputs', async t => {
    const { call, messages, echo } = await setup(t)
    echo(messages[0])
    t.mock.method(liveApi, 'stopBrowser', async () => {})
    const done = call.stopBrowser()
    assert.equal(call.getSnapshot().browserCommand, 'stopping')
    await call.sendBrowserInput(key)
    await done
    assert.equal(call.getSnapshot().browserCommand, 'awaiting-departure')
    await call.sendBrowserInput(key)
    assert.equal(messages.length, 1)
  })

  await t.test('legacy silence cannot trigger an alert or change input format', async t => {
    const { call, tick, messages, issues } = await setup(t)
    for (let i = 0; i < 30; i++) tick(2000)
    assert.equal(messages.length, 3)
    await call.sendBrowserInput(key)
    assert.deepEqual(JSON.parse(messages.at(-1).text), key)
    assert.deepEqual(issues, [])
  })

  await t.test('a hidden tab cancels its pending check, return validates again, replacement forgets the clock', async t => {
    const { call, tick, messages, echo, issues, visibility, helper, add, stop, watch, observe } = await setup(t)
    echo(messages[0])
    await call.sendBrowserInput(key)
    visibility(true)
    tick(60000)
    assert.equal(messages.length, 2)
    visibility(false)
    tick(2000)
    echo(messages.at(-1))
    observe(false)
    tick(60000)
    assert.deepEqual(issues, [])
    stop()
    observe(true)
    const old = messages.at(-1)
    const replacement = add(helper.identity, 'NEXT')
    const detach = watch()
    assert.equal(messages.at(-1).topic, 'shiba.health.OWNER.NEXT')
    echo(old, replacement)
    echo(messages.at(-1), helper)
    await call.sendBrowserInput(key)
    assert.equal(JSON.parse(messages.at(-1).text).expiresMs, undefined)
    detach()
    tick(60000)
    assert.deepEqual(issues, [])
  })

  await t.test('replacing a helper cancels queued checks and lets new input schedule its own', async t => {
    const { call, tick, messages, echo, helper } = await setup(t)
    echo(messages[0])
    tick(500)
    await call.sendBrowserInput(key)
    helper.sid = 'NEXT'
    tick(500)
    const replacement = messages.at(-1)
    assert.equal(replacement.topic, 'shiba.health.OWNER.NEXT')
    echo(replacement)
    tick(750)
    assert.equal(messages.length, 3)

    await call.sendBrowserInput(key)
    tick(749)
    assert.equal(messages.length, 4)
    tick(1)
    assert.equal(messages.length, 5)
    assert.equal(messages.at(-1).topic, replacement.topic)
  })

  await t.test('an in-place SID change renegotiates deadlines without a roster update', async t => {
    const { call, tick, messages, echo, issues, helper } = await setup(t)
    echo(messages[0])
    const old = messages[0]
    helper.sid = 'REPLACED'
    tick(1000)
    assert.equal(messages.at(-1).topic, 'shiba.health.OWNER.REPLACED')
    echo(old)
    const fresh = messages.at(-1)
    await call.sendBrowserInput(key)
    assert.equal(JSON.parse(messages.at(-1).text).expiresMs, undefined)
    echo(fresh, helper, fresh.text + ':42')
    await call.sendBrowserInput(key)
    const deadline = JSON.parse(messages.at(-1).text).expiresMs
    assert.ok(deadline >= 3042 && deadline < 4042)
    tick(750)
    for (let i = 0; i < 3; i++) tick(2000)
    assert.deepEqual(issues, ['input'])
    helper.sid = 'NEW'
    tick(1000)
    assert.equal(messages.at(-1).topic, 'shiba.health.OWNER.NEW')
    assert.deepEqual(issues, ['input', ''])
  })

  await t.test('a guest never probes, static video with arriving frames stays quiet, presentation can resume', async t => {
    const { call, tick, messages, issues, quality, visibility } = await setup(t, false)
    await call.sendBrowserInput(key)
    for (let i = 0; i < 20; i++) {
      quality.totalVideoFrames++
      tick(1000)
    }
    visibility(true)
    tick(60000)
    visibility(false)
    for (let i = 0; i < 7; i++) tick(1000)
    assert.deepEqual(issues, [])
    tick(1000)
    assert.deepEqual(issues, ['video'])
    quality.totalVideoFrames++
    tick(1000)
    assert.deepEqual(issues, ['video'])
    tick(1000)
    quality.totalVideoFrames++
    tick(1000)
    assert.deepEqual(issues, ['video'])
    quality.totalVideoFrames++
    tick(1000)
    assert.deepEqual(issues, ['video', ''])
    assert.deepEqual(messages, [])
  })
})
