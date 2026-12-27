import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialAccount, updateAccount } from '../src/application/service/account-state.ts'
import { emptyLine, updateLine } from '../src/application/command-line.ts'
import { loungeNavigation } from '../src/features/lounge/navigation.ts'
import { roomEventStream } from '../src/features/rooms/live-api-events.server.ts'

test('save preserves the exit destination until completion and keeps edits on failure', () => {
  const draft = { name: 'Ada' }
  const edited = updateAccount(initialAccount, { type: 'edit', draft })
  const confirm = updateAccount(edited, { type: 'leave', destination: 0 })
  assert.equal(confirm.phase, 'confirming')
  assert.equal(updateAccount(confirm, { type: 'clear' }).changes, draft)
  assert.equal(updateAccount(confirm, { type: 'discard' }), initialAccount)
  const saving = updateAccount(confirm, { type: 'save' })
  assert.equal(saving.destination, 0)
  for (const type of ['clear', 'save', 'discard', 'sign-out', 'read-image'])
    assert.equal(updateAccount(saving, { type }), saving)
  const failed = updateAccount(saving, { type: 'error', message: 'offline' })
  assert.deepEqual(failed, { phase: 'editing', changes: draft, notice: 'offline' })
  const retry = updateAccount(failed, { type: 'save' })
  assert.deepEqual(updateAccount(retry, { type: 'saved' }), { phase: 'editing', notice: 'Saved' })
})

test('portrait decoding blocks navigation and sign-out until settled', () => {
  const reading = updateAccount(initialAccount, { type: 'read-image' })
  assert.equal(updateAccount(reading, { type: 'leave', destination: 1 }), reading)
  assert.equal(updateAccount(reading, { type: 'sign-out' }), reading)
  const edited = updateAccount(reading, { type: 'edit', draft: { name: 'Ada', portrait: 'photo' } })
  assert.equal(edited.changes.portrait, 'photo')
  const out = updateAccount(initialAccount, { type: 'sign-out' })
  assert.equal(updateAccount(out, { type: 'saved' }), out)
  assert.equal(updateAccount(out, { type: 'sign-in' }), initialAccount)
})

test('a sheet can cover search, changing conversation clears both, leaving a route keeps the new selection', () => {
  const group = loungeNavigation({}, { type: 'route', id: 'room' })
  const searching = loungeNavigation(group, { type: 'search', key: 'group:room' })
  const covered = loungeNavigation(searching, { type: 'sheet', page: 'Members' })
  assert.equal(covered.finding, 'group:room')
  const selected = { kind: 'direct', id: 'friend' }
  const direct = loungeNavigation(covered, { type: 'choose', selected })
  assert.deepEqual(direct, { routeId: 'room', selected })
  assert.equal(loungeNavigation(direct, { type: 'route' }).selected, selected)
  assert.deepEqual(loungeNavigation(covered, { type: 'route', id: 'room' }), group)
})

test('terminal recall restores the draft, completion and typing leave history', () => {
  const entries = ['help', 'home']
  const recall = (state, step) => updateLine(state, { type: 'recall', step, entries })
  const draft = updateLine(emptyLine, { type: 'edit', line: 'h' })
  const first = recall(recall(draft, -1), -1)
  assert.equal(recall(first, -1).line, 'help')
  assert.deepEqual(recall(recall(first, 1), 1), draft)
  const next = updateLine(first, { type: 'complete', options: entries })
  assert.equal(next.line, 'home')
  assert.equal(recall(next, 1).line, 'home')
  assert.deepEqual(updateLine(next, { type: 'edit', line: '' }), emptyLine)
})

function stream(t) {
  let socket
  const original = globalThis.WebSocket
  const abort = new AbortController()
  t.after(() => { abort.abort(); globalThis.WebSocket = original })
  globalThis.WebSocket = class {
    static OPEN = 1
    static CLOSING = 2
    readyState = 0
    sent = []
    constructor() { socket = this }
    send(value) { this.sent.push(JSON.parse(value).type) }
    close() { this.readyState = 3; this.onclose() }
    open() { this.readyState = 1; this.onopen() }
    emit(type, chatroom_id = 'room') { this.onmessage({ data: JSON.stringify({ type, data: { chatroom_id } }) }) }
  }
  const response = roomEventStream('room', 'test', abort.signal)
  return { socket, response }
}

test('room stream gates events on one matching subscription and closes once on deletion', async t => {
  const { socket, response } = stream(t)
  socket.open()
  socket.emit('subscribed', 'other')
  socket.emit('message_new')
  socket.emit('subscribed')
  socket.emit('subscribed')
  socket.emit('message_edit')
  socket.emit('chatroom_deleted')
  socket.emit('message_new')
  assert.deepEqual(socket.sent, ['subscribe', 'unsubscribe'])
  assert.equal(await response.text(), 'retry: 3000\n\ndata: ready\n\ndata: messages\n\ndata: room-deleted\n\n')
})

test('cancel while connecting ignores a late socket open', async t => {
  const { socket, response } = stream(t)
  await response.body.cancel()
  socket.open()
  socket.emit('subscribed')
  assert.deepEqual(socket.sent, [])
})

test('Escape lock retries after rejection and ignores stale completions', async () => {
  const { escapeLock } = await import('../src/features/browser/use-control-pad.ts')
  const attempts = []
  let releases = 0
  const sync = escapeLock({
    lock() {
      const request = Promise.withResolvers()
      attempts.push(request)
      return request.promise
    },
    unlock() { releases++ },
  })
  sync(true)
  sync(true)
  assert.equal(attempts.length, 1)
  attempts[0].reject()
  await Promise.resolve()
  sync(true)
  sync(false)
  sync(true)
  attempts[1].reject()
  await Promise.resolve()
  sync(true)
  assert.equal(attempts.length, 3)
  attempts[2].resolve()
  await Promise.resolve()
  sync(false)
  sync(false)
  assert.equal(releases, 2)
})

test('a newer wallpaper cancels the reader and supersedes a pending decode', async t => {
  const { wallpaperUpload } = await import('../src/application/service/wallpaper-upload.ts')
  const readers = []
  const decodes = []
  for (const key of ['Image', 'FileReader']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else delete globalThis[key]
    })
  }
  globalThis.FileReader = class {
    readAsDataURL(file) { this.result = file; readers.push(this) }
    abort() { this.aborted = true; this.onabort() }
  }
  globalThis.Image = class {
    decode() {
      const result = Promise.withResolvers()
      decodes.push(result)
      return result.promise
    }
  }
  const upload = wallpaperUpload()
  const first = upload.read('first')
  const second = upload.read('second')
  assert.equal(readers[0].aborted, true)
  assert.equal(await first, undefined)
  readers[1].onload()
  await Promise.resolve()
  const third = upload.read('third')
  readers[2].onload()
  await Promise.resolve()
  decodes[1].resolve()
  assert.equal(await third, 'third')
  decodes[0].reject(new Error('late failure'))
  assert.equal(await second, undefined)
  const last = upload.read('last')
  readers[3].onerror(new Error('cannot read'))
  await assert.rejects(last, { message: 'cannot read' })
})

test('moderation and membership changes reach the room until access is revoked', async t => {
  const { socket, response } = stream(t)
  socket.open()
  socket.emit('subscribed')
  socket.emit('participant_muted')
  socket.emit('membership_changed')
  socket.emit('access_revoked')
  socket.emit('message_new')
  assert.equal(socket.readyState, 3)
  assert.equal(await response.text(), 'retry: 3000\n\ndata: ready\n\ndata: browser\n\ndata: membership\n\ndata: room-deleted\n\n')
})

test('a socket batch refreshes each changed resource once and revocation still closes immediately', async t => {
  const { socket, response } = stream(t)
  socket.open()
  const batch = (...events) => socket.onmessage({
    data: events.map(type => JSON.stringify({ type, data: { chatroom_id: 'room' } })).join('\n'),
  })
  batch('subscribed', 'message_new', 'participant_joined', 'message_edit', 'participant_left', 'message_delete')
  batch('message_new', 'access_revoked', 'membership_changed')
  assert.equal(socket.readyState, 3)
  assert.equal(await response.text(), 'retry: 3000\n\ndata: ready\n\ndata: messages\n\ndata: browser\n\ndata: messages\n\ndata: room-deleted\n\n')
})
