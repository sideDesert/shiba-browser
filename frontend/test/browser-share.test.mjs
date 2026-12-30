import assert from 'node:assert/strict'
import { test } from 'node:test'
import { offlineCall } from './offline-call.mjs'

test('partial screen publication releases both tracks and permits an immediate retry', async t => {
  const { BrowserCall, liveApi, createQueryClient, Room } = await offlineCall(t)
  t.mock.method(liveApi, 'activeCall', async () => 'call')
  t.mock.method(liveApi, 'joinCall', async () => ({ callId: 'call' }))
  t.mock.method(liveApi, 'leaveCall', async () => {})
  const sources = ['screen_share', 'screen_share_audio']
  const flush = () => new Promise(resolve => setImmediate(resolve))
  for (const failed of sources) for (const late of [false, true]) {
    await t.test(failed + ' fails ' + (late ? 'before' : 'after') + ' sibling publication', async t => {
      const call = new BrowserCall(createQueryClient(), 'room', () => {})
      const connect = t.mock.method(Room.prototype, 'connect')
      await call.connect('join')
      await flush()
      const me = connect.mock.calls[0].this.localParticipant
      const failure = Promise.withResolvers()
      const sibling = Promise.withResolvers()
      const unpublish = t.mock.method(me, 'unpublishTrack')
      const publish = me.publishTrack
      const first = []
      me.publishTrack = async track => {
        if (first.length < 2) {
          first.push(track)
          if (track.source === failed) return failure.promise
          if (late) await sibling.promise
        }
        return publish(track)
      }
      const sharing = call.toggleDevice('screen')
      await flush()
      assert.equal(first.length, 2)
      const orphan = first.find(track => track.source !== failed)
      const published = me.getTrackPublication(orphan.source)
      assert.equal(published && published.track, late ? undefined : orphan)
      failure.reject(new Error('publish failed'))
      await flush()
      assert.ok(first.every(track => track.stopped))
      assert.equal(call.getSnapshot().sharing, false)
      assert.ok(call.getSnapshot().error)
      await call.toggleDevice('screen')
      const retry = sources.map(source => me.getTrackPublication(source).track)
      assert.ok(retry.every(track => track && !track.stopped && !first.includes(track)))
      sibling.resolve()
      await sharing
      await flush()
      assert.equal(unpublish.mock.callCount(), 1)
      assert.equal(unpublish.mock.calls[0].arguments[0], orphan)
      assert.equal(me.trackPublications.size, 4)
      for (const track of retry) {
        assert.equal(me.getTrackPublication(track.source).track, track)
        assert.ok(!track.stopped)
      }
      assert.equal(call.getSnapshot().sharing, true)
      assert.equal(call.getSnapshot().error, '')
      const stop = me.setScreenShareEnabled = t.mock.fn(() => Promise.all(retry.map(track => me.unpublishTrack(track))))
      await call.toggleDevice('screen')
      assert.deepEqual(stop.mock.calls.map(c => c.arguments), [[false, { audio: true }]])
      assert.equal(call.getSnapshot().sharing, false)
      assert.ok(retry.every(track => track.stopped))
      assert.equal(me.trackPublications.size, 2)
      call.leave()
    })
  }
})
