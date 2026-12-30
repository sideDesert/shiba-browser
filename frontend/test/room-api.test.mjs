import assert from 'node:assert/strict'
import { test } from 'node:test'
import server from '../dist/server/server.js'

const origin = 'https://shiba.example'
const room = 'fb909601-c133-4149-9afb-9b41ac491a34'
const access = 'test-access'
const roomPath = '/api/chatrooms/' + room
const rawRoom = { id: room, name: 'Film Club', invite_code: 'test-invite', my_role: 'admin', master: { email: 'host@example.test' } }
const rawMessage = {
  id: 'm1', chatroom_id: room, user_id: 'u1', content: 'Ready?', created_at: '2026-12-02T19:00:00Z',
  user: { display_name: 'Aiko', email: 'aiko@example.test' },
}

function browser(action, { body, cookie = 'shiba_access=' + access, site = origin } = {}) {
  const headers = new Headers({ cookie })
  if (body) {
    headers.set('Content-Type', 'application/json')
    headers.set('Origin', site)
  }
  return server.fetch(new Request(origin + '/api/rooms?action=' + action + '&room=' + room, {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
  }))
}

function backend(t, handler) {
  t.mock.method(globalThis, 'fetch', (url, options) => handler(new URL(url).pathname, options))
}

test('live room operations require a session and same-origin writes', async t => {
  backend(t, () => assert.fail('No backend requests expected'))
  assert.equal((await browser('rooms', { cookie: '' })).status, 401)
  assert.equal((await browser('send', { body: { content: 'Ready?' }, site: 'https://elsewhere.example' })).status, 403)
  assert.equal((await browser('send', { body: { content: ' ' } })).status, 400)
})

test('room writes behind TLS termination accept only the configured public origin', async t => {
  const previousOrigin = process.env.SHIBA_PUBLIC_ORIGIN
  process.env.SHIBA_PUBLIC_ORIGIN = origin
  t.after(() => {
    if (previousOrigin === undefined) delete process.env.SHIBA_PUBLIC_ORIGIN
    else process.env.SHIBA_PUBLIC_ORIGIN = previousOrigin
  })
  backend(t, (path, options) => {
    assert.equal(path, '/api/chatrooms')
    assert.equal(options.method, 'POST')
    return Response.json(rawRoom, { status: 201 })
  })
  const createRoom = site => server.fetch(new Request('http://shiba-frontend:3000/api/rooms?action=create', {
    method: 'POST',
    headers: { Cookie: 'shiba_access=' + access, 'Content-Type': 'application/json', Origin: site },
    body: JSON.stringify({ name: 'Film Club' }),
  }))
  assert.equal((await createRoom(origin)).status, 201)
  assert.equal((await createRoom('http://shiba-frontend:3000')).status, 403)
})

test('room and chat responses expose only public room fields and sort history chronologically', async t => {
  backend(t, (path, options) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + access)
    if (path === '/api/chatrooms') return Response.json({ chatrooms: [rawRoom] })
    assert.equal(path, roomPath + '/messages')
    if (options.method === 'POST') {
      assert.deepEqual(JSON.parse(options.body), { content: 'Ready?' })
      return Response.json(rawMessage, { status: 201 })
    }
    return Response.json({ messages: [{ ...rawMessage, id: 'm2' }, { ...rawMessage, is_deleted: true }, rawMessage] })
  })
  const rooms = await browser('rooms')
  assert.equal(rooms.headers.get('Cache-Control'), 'private, no-store')
  assert.deepEqual(await rooms.json(), [{ id: room, name: 'Film Club', role: 'admin' }])
  const history = await (await browser('history')).json()
  assert.deepEqual(history.map(message => message.id), ['m1', 'm2'])
  assert.deepEqual(history[0], {
    id: 'm1', userId: 'u1', author: 'Aiko', content: 'Ready?', createdAt: rawMessage.created_at,
  })
  const sent = await browser('send', { body: { content: 'Ready?' } })
  assert.equal(sent.status, 201)
  assert.deepEqual(await sent.json(), history[0])
})

test('only the dedicated invite request returns a code and preserves backend denials', async t => {
  let allowed = true
  backend(t, (path, options) => {
    assert.equal(path, roomPath + '/invite')
    assert.equal(options.headers.Authorization, 'Bearer ' + access)
    return allowed ? Response.json({ invite_code: 'private-code' }) : Response.json({ error: 'forbidden' }, { status: 403 })
  })
  const response = await browser('invite')
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
  assert.equal(await response.json(), 'private-code')
  allowed = false
  assert.equal((await browser('invite')).status, 403)
})

test('all deletion patterns in a six-message history preserve order and public fields', async t => {
  const source = Array.from({ length: 6 }, (_, index) => ({
    ...rawMessage, id: 'message-' + index, created_at: new Date(index * 1000).toISOString(),
  }))
  let messages = null
  backend(t, () => Response.json({ messages }))
  assert.deepEqual(await (await browser('history')).json(), [])

  for (let deleted = 0; deleted < 2 ** source.length; deleted++) {
    messages = source.map((message, index) => deleted & (1 << index) ? { ...message, is_deleted: true } : message).reverse()
    const expected = source.filter((_, index) => !(deleted & (1 << index))).map(message => ({
      id: message.id, userId: 'u1', author: 'Aiko', content: 'Ready?', createdAt: message.created_at,
    }))
    const response = await browser('history')
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), expected, 'deletion mask ' + deleted)
  }
})

test('message admission trims and measures UTF-8 bytes consistently at the limit', async t => {
  let forwarded = 0
  backend(t, (path, options) => {
    assert.equal(path, roomPath + '/messages')
    forwarded++
    return Response.json({ ...rawMessage, content: JSON.parse(options.body).content })
  })

  for (const [character, bytes] of [['x', 1], ['é', 2], ['漢', 3], ['🦊', 4]]) {
    const repeats = Math.floor(3998 / bytes)
    const prefix = character.repeat(repeats)
    for (const size of [3999, 4000, 4001]) {
      const content = prefix + 'x'.repeat(size - repeats * bytes)
      const response = await browser('send', { body: { content: ' \n' + content + '\t ' } })
      assert.equal(response.status, size > 4000 ? 400 : 201, character + ' at ' + size + ' bytes')
      if (response.ok) assert.equal((await response.json()).content, content)
    }
  }
  assert.equal(forwarded, 8)
})

test('call admission renews the session and only returns the SFU credentials', async t => {
  const configuredUrl = process.env.SHIBA_PUBLIC_LIVEKIT_URL || 'wss://sfu.example'
  backend(t, (path, options) => {
    if (path === '/auth/refresh') return Response.json({ access_token: access, refresh_token: 'fresh', expires_in: 3600 })
    assert.equal(path, roomPath + '/call/join')
    assert.equal(options.headers.Authorization, 'Bearer ' + access)
    return Response.json({ call: { id: 'call-1' }, token: 'scoped-room-ticket', livekit_url: 'wss://sfu.example' })
  })
  const admission = await browser('join-call', { body: {}, cookie: 'shiba_refresh=old' })
  assert.equal(admission.headers.getSetCookie().length, 2)
  assert.deepEqual(await admission.json(), { callId: 'call-1', token: 'scoped-room-ticket', url: configuredUrl })
})

test('stopping the browser targets the current call and leaves the call running', async t => {
  const callId = '2df7470b-c94a-4ed4-8093-d679140c72dc'
  let stops = 0
  backend(t, (path, options) => {
    if (path === roomPath + '/call') return Response.json({ call: { id: callId } })
    assert.equal(path, '/api/calls/' + callId + '/browser/stop')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.Authorization, 'Bearer ' + access)
    stops++
    return Response.json({ message: 'browser stopped' })
  })
  assert.equal((await browser('stop-browser', { body: { callId: room } })).status, 400)
  assert.equal((await browser('stop-browser', { body: { callId } })).status, 204)
  assert.equal(stops, 1)
})

test('only a missing active call counts as an idle room', async t => {
  let status = 404
  backend(t, () => Response.json({ error: status === 404 ? 'no_active_call' : 'not_member' }, { status }))
  assert.equal(await (await browser('call')).json(), null)
  status = 403
  assert.equal((await browser('call')).status, 403)
})

test('an SFU startup failure can be distinguished from an API outage', async t => {
  backend(t, () => Response.json({
    error: 'internal_error', message: 'failed to create livekit room: private endpoint details',
  }, { status: 500 }))
  const response = await browser('start-call', { body: {} })
  assert.equal(response.status, 503)
  const issue = await response.json()
  assert.equal(issue.code, 'sfu_unavailable')
  assert.equal(issue.message.includes('private endpoint'), false)
})

test('room events subscribe upstream with server-held credentials and forward unique room invalidations per frame', async t => {
  backend(t, (path) => {
    assert.equal(path, roomPath)
    return Response.json(rawRoom)
  })
  let socket
  class Socket {
    static OPEN = 1
    static CLOSING = 2
    readyState = 1
    writes = []
    constructor(url, options) {
      assert.equal(url.pathname, '/ws')
      assert.equal(options.headers.Authorization, 'Bearer ' + access)
      socket = this
    }
    send(message) { this.writes.push(JSON.parse(message)) }
    close() { this.readyState = 3 }
  }
  const original = globalThis.WebSocket
  globalThis.WebSocket = Socket
  t.after(() => { globalThis.WebSocket = original })
  const response = await browser('events')
  assert.equal(response.headers.get('Content-Type'), 'text/event-stream')
  const reader = response.body.getReader()
  const next = async () => new TextDecoder().decode((await reader.read()).value)
  try {
    await next()
    socket.onopen()
    assert.deepEqual(socket.writes[0], { type: 'subscribe', chatroom_id: room })
    const frame = (type, data) => JSON.stringify({ type, data })
    socket.onmessage({ data: [
      frame('subscribed', { chatroom_id: room }),
      frame('message_new', { chatroom_id: 'other' }),
      frame('message_new', { chatroom_id: room, message: rawMessage }),
      frame('screening_changed', { chatroom_id: 'other' }),
      frame('participant_joined', { chatroom_id: room }),
      frame('screening_changed', { chatroom_id: room }),
      frame('participant_left', { chatroom_id: room }),
    ].join('\n') })
    assert.equal(await next(), 'data: ready\n\n')
    assert.equal(await next(), 'data: messages\n\n')
    assert.equal(await next(), 'data: browser\n\n')
    socket.onmessage({ data: [
      frame('message_new', { chatroom_id: room, message: rawMessage }),
      frame('screening_changed', { chatroom_id: room }),
    ].join('\n') })
    assert.equal(await next(), 'data: messages\n\n')
    assert.equal(await next(), 'data: browser\n\n')
  } finally {
    await reader.cancel()
  }
  assert.equal(socket.readyState, 3)
})

test('a direct room link checks membership and renders the selected Lounge conversation', async t => {
  const requests = []
  backend(t, path => {
    requests.push(path)
    if (path === '/api/users/me') return Response.json({ display_name: 'Aiko' })
    if (path === roomPath) return Response.json(rawRoom)
    assert.fail('Unexpected backend route ' + path)
  })
  const response = await server.fetch(new Request(origin + '/rooms/' + room + '?chat=true', {
    headers: { Cookie: 'shiba_access=' + access },
  }))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  const html = await response.text()
  assert.ok(html.includes('aria-label="Lounge window"'))
  assert.ok(html.includes('Film Club'))
  assert.ok(html.includes('Retry Status'))
  assert.equal(html.includes('Beyond the harbor'), false)
  assert.equal(html.includes('Prototype variants'), false)
  assert.equal(html.includes('host@example.test'), false)
  assert.deepEqual(requests, ['/api/users/me', roomPath])
})

test('room access distinguishes missing membership from service failures', async t => {
  let status = 404
  backend(t, path => path === '/api/users/me'
    ? Response.json({ display_name: 'Aiko' })
    : Response.json({ error: 'room_error' }, { status }))
  const openRoom = () => server.fetch(new Request(origin + '/rooms/' + room, {
    headers: { Cookie: 'shiba_access=' + access },
  }))
  const missing = await openRoom()
  assert.equal(missing.status, 404)
  assert.equal((await missing.text()).includes('Room unavailable'), true)
  status = 503
  const unavailable = await openRoom()
  assert.ok(unavailable.status >= 500)
  assert.equal((await unavailable.text()).includes('Couldn’t load this room'), true)
})

test('group admin controls validate and forward authenticated leave and delete requests', async t => {
  const memberId = '9f7211ec-44a2-496f-ac88-ef89af252ee7'
  const calls = []
  backend(t, (path, options) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + access)
    calls.push([path, options.method, options.body && JSON.parse(options.body)])
    return Response.json({})
  })

  assert.equal((await browser('transfer-host', { body: { memberId: 'invalid' } })).status, 400)
  assert.equal((await browser('leave-room', { body: { memberId: 'invalid' } })).status, 400)
  assert.equal((await browser('delete-room', { body: {}, site: 'https://elsewhere.example' })).status, 403)
  assert.equal((await browser('leave-room', { body: { memberId } })).status, 400)
  assert.equal((await browser('leave-room', { body: {} })).status, 204)
  assert.equal((await browser('delete-room', { body: {} })).status, 204)

  assert.deepEqual(calls, [
    [roomPath + '/leave', 'POST', {}],
    [roomPath, 'DELETE', undefined],
  ])
})

test('browser startup reports only the active call and terminal worker state to members', async t => {
  const callId = '49ccc35b-6044-45a3-987c-184cb07bba02'
  let container
  let allowed = false
  backend(t, (path, options) => {
    assert.equal(path, roomPath + '/call')
    assert.equal(options.headers.Authorization, 'Bearer ' + access)
    if (!allowed) return Response.json({ error: 'not_member' }, { status: 403 })
    return Response.json({ call: { id: callId, browser_container: container, participants: [{ user_id: 'private' }] } })
  })
  assert.equal((await browser('browser-startup', { cookie: '' })).status, 401)
  assert.equal((await browser('browser-startup')).status, 403)
  allowed = true
  for (const phase of [null, undefined, 'Pending', 'Running', 'Terminating', 'Unknown', 'Failed', 'Succeeded']) {
    container = phase === null ? null : { phase, pod_name: 'private' }
    const response = await browser('browser-startup')
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await response.json(), { callId, terminal: phase === 'Failed' || phase === 'Succeeded' })
  }
})

test('moderation checks active call identity and targets the selected member', async t => {
  const callId = '49ccc35b-6044-45a3-987c-184cb07bba02'
  const memberId = '82f80fa9-4540-4b31-931d-26398d7fd7f0'
  const calls = []
  backend(t, (path, options) => {
    if (path === roomPath + '/call') return Response.json({ call: { id: callId, participants: [{ user_id: memberId, is_muted: false }] } })
    if (path.endsWith('/browser/status')) return Response.json({ is_active: true })
    calls.push([path, options.method, options.body && JSON.parse(options.body)])
    return Response.json({})
  })
  assert.deepEqual(await (await browser('moderation')).json(), {
    id: callId, participants: [{ user_id: memberId, is_muted: false }], browser: true,
  })
  assert.equal((await browser('kick', { body: { memberId, callId: room } })).status, 400)
  for (const action of ['mute', 'unmute', 'kick', 'end-call', 'ban-member', 'read-message']) {
    assert.equal((await browser(action, { body: { memberId, callId, messageId: memberId } })).status, 204)
  }
  assert.deepEqual(calls, [
    ['/api/calls/' + callId + '/mute/' + memberId, 'POST', { muted: true }],
    ['/api/calls/' + callId + '/mute/' + memberId, 'POST', { muted: false }],
    ['/api/calls/' + callId + '/kick/' + memberId, 'POST', undefined],
    [roomPath + '/call/end', 'POST', undefined],
    [roomPath + '/members/' + memberId + '/ban', 'POST', undefined],
    ['/api/messages/' + memberId + '/read', 'POST', undefined],
  ])
})

test('screening changes send a call-scoped refresh hint without client-supplied host data', async t => {
  const callId = '2df7470b-c94a-4ed4-8093-d679140c72dc'
  const requests = []
  backend(t, (path, options) => {
    requests.push([path, options.method, options.body])
    return new Response(null, { status: 204 })
  })
  assert.equal((await browser('screening-changed', { body: { callId: 'bad' } })).status, 400)
  assert.equal((await browser('screening-changed', { body: { callId, name: 'fake' } })).status, 204)
  assert.deepEqual(requests, [['/api/calls/' + callId + '/presence', 'POST', undefined]])
})

test('late departure targets the admitted call, even when the room has changed calls', async t => {
  const callId = '2df7470b-c94a-4ed4-8093-d679140c72dc'
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([url.pathname + url.search, options.method])
    return new Response(null, { status: 204 })
  })
  assert.equal((await browser('leave-call', { body: { callId: 'invalid' } })).status, 400)
  assert.equal((await browser('leave-call', { body: { callId } })).status, 204)
  assert.deepEqual(requests, [[roomPath + '/call/leave?call_id=' + callId, 'POST']])
})

test('history validators require live authorization and isolate sessions, peers, filters and changes', async t => {
  let status = 200
  let message = rawMessage
  let calls = 0
  backend(t, path => {
    calls++
    if (status !== 200) return Response.json({}, { status })
    if (path.startsWith('/api/friends/')) return Response.json([])
    return Response.json({ messages: [message] })
  })
  const group = 'action=history&room=' + room
  const direct = 'action=direct-history&peer=' + room
  const get = (query, tag, user = access) => {
    const headers = new Headers({ cookie: 'shiba_access=' + user })
    if (tag) headers.set('If-None-Match', tag)
    return server.fetch(new Request(origin + '/api/rooms?' + query, { headers }))
  }
  const first = await get(group)
  const tag = first.headers.get('etag')
  assert.equal(first.status, 200)
  assert.ok(tag)
  const unchanged = await get(group, tag)
  assert.equal(unchanged.status, 304)
  assert.equal(unchanged.headers.get('etag'), tag)
  assert.equal(unchanged.headers.get('cache-control'), 'private, no-store')
  assert.equal(await unchanged.text(), '')
  assert.equal(calls, 2)
  assert.equal((await get(group, tag, 'another-session')).status, 200)
  assert.equal((await get(group + '&deleted=1', tag)).status, 200)
  message = { ...rawMessage, content: 'Edited.' }
  const edited = await get(group, tag)
  assert.equal((await edited.json())[0].content, 'Edited.')
  assert.notEqual(edited.headers.get('etag'), tag)
  const directTag = (await get(direct)).headers.get('etag')
  assert.ok(directTag)
  assert.equal((await get(direct, directTag)).status, 304)
  assert.equal((await get(direct.replace(room, '019cab19-338a-4bb5-9ce8-55d08e6656a2'), directTag)).status, 200)
  status = 403
  assert.equal((await get(direct, directTag)).status, 403)
  status = 503
  assert.equal((await get(group, tag)).status, 502)
  status = 401
  assert.equal((await get(direct, directTag)).status, 401)
})

test('worker probes bind room and active call without querying the full screening', async t => {
  const callId = '49ccc35b-6044-45a3-987c-184cb07bba02'
  const probe = () => browser('browser-startup&callId=' + callId)
  let allowed = false
  let fallback = false
  let status
  backend(t, (path, options) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + access)
    if (fallback && path === roomPath + '/call') return Response.json({ call: { id: callId, browser_container: { phase: 'Failed' } } })
    assert.equal(path, '/api/calls/' + callId + '/browser/status')
    if (!allowed) return Response.json({ error: 'not_member' }, { status: 403 })
    return Response.json(status)
  })
  assert.equal((await browser('browser-startup&callId=bad')).status, 400)
  assert.equal((await probe()).status, 403)
  allowed = true
  for (const phase of ['Pending', 'Running', 'Unschedulable', 'Delayed', 'Failed', 'Succeeded', 'Expired', 'Terminating', 'Unknown']) {
    const delayed = phase === 'Unschedulable' || phase === 'Delayed'
    const terminal = ['Failed', 'Succeeded', 'Expired'].includes(phase)
    const container = { call_id: callId, pod_name: 'private', phase }
    status = { chatroom_id: room, container, is_active: delayed || phase === 'Running' || phase === 'Pending' }
    const response = await probe()
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await response.json(), { callId, terminal, delayed })
  }
  status = { chatroom_id: room, is_active: false, container: {
    call_id: callId, phase: 'Failed', profile_unavailable: true, private_detail: 'not for the client',
  } }
  assert.deepEqual(await (await probe()).json(), { callId, terminal: true, delayed: false, profileUnavailable: true })
  status = { chatroom_id: room, is_active: true }
  assert.equal((await (await probe()).json()).terminal, false)
  status.is_active = false
  assert.deepEqual(await (await probe()).json(), { callId, terminal: true, delayed: false })
  status.chatroom_id = callId
  assert.equal((await probe()).status, 400)
  status = { chatroom_id: room, is_active: false, container: { call_id: room, phase: 'Failed' } }
  assert.equal((await probe()).status, 400)
  fallback = true
  status = { is_active: false }
  assert.deepEqual(await (await probe()).json(), { callId, terminal: true })
})

test('new joins and returning dormant calls preserve browser ownership hints', async t => {
  const callId = '49ccc35b-6044-45a3-987c-184cb07bba02'
  backend(t, path => {
    assert.ok(path === roomPath + '/call/start' || path === roomPath + '/call/join')
    return Response.json({
      call: { id: callId, browser_container: { pod_name: 'browser-alice', phase: 'Pending' } },
      token: 'test', livekit_url: 'wss://sfu.example',
    })
  })
  for (const action of ['join-call', 'start-call']) {
    const response = await browser(action, { body: {} })
    assert.equal((await response.json()).browserPod, 'browser-alice')
  }
})

test('an uncertain browser operation gives a safe explanation without forwarding operational details', async t => {
  const callId = '49ccc35b-6044-45a3-987c-184cb07bba02'
  backend(t, path => {
    if (path === roomPath + '/call') return Response.json({ call: { id: callId } })
    return Response.json({ error: 'browser_unavailable', message: 'private endpoint' }, { status: 503 })
  })
  for (const action of ['start-browser', 'stop-browser']) {
    const response = await browser(action, { body: { callId } })
    assert.equal(response.status, 503)
    const issue = await response.json()
    assert.equal(issue.code, 'browser_unavailable')
    assert.ok(issue.message.includes('Check the call'))
    assert.equal(issue.message.includes('private'), false)
  }
})

test('browser start carries the revision from the authenticated call lookup only', async t => {
  const callId = '49ccc35b-6044-45a3-987c-184cb07bba02'
  let revision = 'from-server'
  backend(t, (path, options) => {
    if (path === roomPath + '/call') return Response.json({ call: { id: callId, browser_revision: revision } })
    assert.equal(path, '/api/calls/' + callId + '/browser/start')
    assert.equal(options.headers['x-browser-revision'], revision)
    return Response.json({}, { status: 201 })
  })
  const start = () => browser('start-browser', { body: { callId, revision: 'from-user' } })
  assert.equal((await start()).status, 204)
  revision = undefined
  assert.equal((await start()).status, 204)
})

test('Stop preserves the worker selected at the time of the click through a concurrent restart', async t => {
  const callId = '49ccc35b-6044-45a3-987c-184cb07bba02'
  const first = 'dfe90f57-a148-41c2-95c2-c47ddc04bd07'
  const second = '64f70145-8efa-47e7-8a6b-366850614e34'
  const stopped = []
  let current = first
  backend(t, (path, options) => {
    const call = { id: callId, browser_container: { pod_name: 'browser-alice', attempt_id: current } }
    if (path === roomPath + '/call') return Response.json({ call })
    if (path === roomPath + '/call/join') return Response.json({ call, token: 'test', livekit_url: 'wss://sfu.example' })
    if (path.endsWith('/browser/start')) return Response.json({ container: { attempt_id: first } }, { status: 201 })
    assert.equal(path, '/api/calls/' + callId + '/browser/stop')
    const target = options.headers['x-browser-attempt']
    stopped.push(target)
    if (target !== current) return Response.json({ error: 'browser_changed', message: 'Browser changed.' }, { status: 409 })
    return Response.json({})
  })
  assert.equal((await browser('start-browser', { body: { callId } })).status, 204)
  const started = await browser('start-browser', { body: { callId, includeAttempt: true } })
  assert.equal(await started.json(), first)
  assert.equal((await (await browser('join-call', { body: {} })).json()).browserAttempt, first)
  current = second
  const stop = attempt => browser('stop-browser', { body: { callId, attempt } })
  assert.equal((await stop('invalid')).status, 400)
  const stale = await stop(first)
  assert.equal(stale.status, 409)
  assert.equal((await stale.json()).code, 'browser_changed')
  assert.equal((await stop(second)).status, 204)
  assert.equal((await stop(undefined)).status, 204)
  assert.deepEqual(stopped, [second, second])
})

test('direct history accepts only the offered upstream validator and checks changed bodies', async t => {
  const query = '?action=direct-history&peer=' + room
  const url = origin + '/api/rooms' + query
  let offered
  let reply = () => Response.json([])
  backend(t, (path, options) => {
    assert.equal(path, '/api/friends/' + room + '/messages')
    offered = new Headers(options.headers).get('If-None-Match')
    return reply()
  })
  const get = (tag, suffix = '') => {
    const headers = new Headers({ cookie: 'shiba_access=' + access })
    if (tag) headers.set('If-None-Match', tag)
    return server.fetch(new Request(url + suffix, { headers }))
  }
  const first = await get()
  const tag = first.headers.get('etag')
  assert.ok(tag)
  assert.equal(offered, null)
  assert.equal((await get(tag)).status, 304)
  assert.equal(offered, tag)
  assert.equal((await get(tag, '&other=1')).status, 200)
  assert.equal(offered, null)
  reply = () => new Response(null, { status: 304, headers: { ETag: tag } })
  const same = await get(tag)
  assert.equal(same.status, 304)
  assert.equal(same.headers.get('etag'), tag)
  assert.equal(await same.text(), '')
  assert.equal((await get()).status, 502)
  assert.equal((await get('W/"' + '!'.repeat(43) + '"')).status, 502)
  assert.equal(offered, null)
  reply = () => new Response(null, { status: 304, headers: { ETag: 'unrelated' } })
  assert.equal((await get(tag)).status, 502)
  reply = () => Response.json([{}], { headers: { ETag: tag } })
  assert.equal((await get(tag)).status, 502)
  reply = () => Response.json([{ id: 'm', userId: 'u', author: 'A', content: 'new', createdAt: rawMessage.created_at }], { headers: { ETag: tag } })
  const changed = await get(tag)
  assert.equal(changed.status, 200)
  assert.notEqual(changed.headers.get('etag'), tag)
  assert.equal((await changed.json())[0].content, 'new')
})

test('an access renewal revalidates DM history under the new session', async t => {
  const url = origin + '/api/rooms?action=direct-history&peer=' + room
  let expired = false
  let refreshed = false
  let stale = false
  backend(t, (path, options) => {
    if (path === '/auth/refresh') {
      refreshed = true
      return Response.json({ access_token: 'next-access', refresh_token: 'next', expires_in: 3600 })
    }
    const token = new Headers(options.headers).get('Authorization')
    if (expired && token === 'Bearer ' + access) return new Response(null, { status: 401 })
    assert.equal(token, 'Bearer ' + (refreshed ? 'next-access' : access))
    if (refreshed) assert.equal(new Headers(options.headers).get('If-None-Match'), null)
    if (stale) return new Response(null, { status: 304, headers: { ETag: tag } })
    return Response.json([])
  })
  const headers = new Headers({ cookie: 'shiba_access=' + access + '; shiba_refresh=test-refresh' })
  const first = await server.fetch(new Request(url, { headers }))
  const tag = first.headers.get('etag')
  assert.ok(tag)
  headers.set('If-None-Match', tag)
  expired = true
  const next = await server.fetch(new Request(url, { headers }))
  assert.ok(refreshed)
  assert.equal(next.status, 200)
  assert.notEqual(next.headers.get('etag'), tag)
  stale = true
  assert.equal((await server.fetch(new Request(url, { headers }))).status, 502)
})

test('call admission IDs stay off URLs and are forwarded only for opted-in starts and joins', async t => {
  const callId = 'afecf4bf-2b93-4119-aaba-9f09584a4282'
  const admissionId = '8ef95cdf-8523-4eb7-aac3-e6434ca75328'
  const seen = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const headers = new Headers(options.headers)
    const optedIn = headers.get('X-Call-Admission')
    seen.push([url.pathname + url.search, optedIn, headers.get('X-Call-Admission-ID')])
    assert.equal(options.method, 'POST')
    assert.equal(headers.get('Authorization'), 'Bearer ' + access)
    if (url.pathname.endsWith('/leave')) return new Response(null, { status: 204 })
    return Response.json({
      call: { id: callId }, token: 'test', livekit_url: 'wss://sfu.example',
      admission_id: optedIn ? admissionId : undefined,
    })
  })
  for (const op of ['start', 'join']) {
    const action = op + '-call'
    assert.equal((await (await browser(action, { body: {} })).json()).admissionId, undefined)
    const tagged = await browser(action, { body: { includeAdmission: true } })
    assert.equal((await tagged.json()).admissionId, admissionId)
    assert.equal((await browser('leave-call', { body: { callId, admissionId } })).status, 204)
    assert.deepEqual(seen.splice(0), [
      [roomPath + '/call/' + op, null, null],
      [roomPath + '/call/' + op, '1', null],
      [roomPath + '/call/leave?call_id=' + callId, null, admissionId],
    ])
  }
  for (const body of [{ admissionId }, { callId, admissionId: null }, { callId, admissionId: 'invalid' }])
    assert.equal((await browser('leave-call', { body })).status, 400)
  assert.equal(seen.length, 0)
})

test('a busy call can be retried without exposing service details', async t => {
  backend(t, () => Response.json({ error: 'call_busy', message: 'private detail' }, { status: 503 }))
  const response = await browser('start-call', { body: { includeAdmission: true } })
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { code: 'call_busy', message: 'The call is busy. Please try again.' })
})
