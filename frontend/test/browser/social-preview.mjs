import { once } from 'node:events'
import { createServer } from 'node:http'
import { preview } from 'vite'

export { host, friend, match, requestId, roomId, code, reset }

const host = { id: 'fab5b3bb-6d21-4f59-86b4-33d38c803bc8', display_name: 'Rowan', friend_number: 100001 }
const friend = { id: '019cab19-338a-4bb5-9ce8-55d08e6656a2', display_name: 'Aya' }
const match = { id: '37cd8df0-6282-4ba5-9bf8-c8936f94661c', display_name: 'Mika', friend_number: 100007 }
const requestId = '94318f13-b877-4808-9b41-b36c224628bf'
const roomId = '507da48a-6177-406f-ad92-3ecfcc84e89b'
const roomPath = '/api/chatrooms/' + roomId
const code = 'Tr7_9ysWLqe54P'
let backend
let server
let previous
let previousBucket

function reset() {
  return {
    room: { id: roomId, name: 'Film club', my_role: 'admin', member_count: 2 },
    inviteRequests: 0, groupMessages: [], notifications: [],
    members: [{ user: host, role: 'admin' }, { user: match, role: 'member' }],
    accepted: false, sent: false, joined: false, messages: [],
  }
}

async function respond(request, response, fixture) {
  const url = new URL(request.url, 'http://localhost')
  const path = url.pathname
  const method = request.method
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const body = chunks.length && path !== '/api/attachments' ? JSON.parse(Buffer.concat(chunks)) : {}
  function json(value, status = 200) {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(value))
  }
  const guest = request.headers.authorization === 'Bearer guest-session'
  if (!guest && request.headers.authorization !== 'Bearer test-session') return json({}, 401)
  const membership = guest ? fixture.members.find(entry => entry.user.id === match.id) : fixture.members[0]
  const room = guest ? { ...fixture.room, my_role: membership && membership.role } : fixture.room
  if (path === '/api/lounge-icons') {
    if (method === 'PATCH') {
      fixture.icon = body.icon
      return json(body)
    }
    return json({ [match.id]: 'flower', ...(fixture.icon && { [host.id]: fixture.icon }) })
  }
  if (path === '/api/attachments') {
    if (method === 'POST') {
      fixture.attachment = { bytes: Buffer.concat(chunks), kind: url.searchParams.get('kind'), target: url.searchParams.get('target') }
      return json({ id: requestId }, 201)
    }
    if (url.searchParams.get('id') !== requestId || !fixture.attachment) return json({}, 404)
    response.writeHead(200, { 'Content-Type': 'image/webp' })
    return response.end(fixture.attachment.bytes)
  }
  if (path === '/api/direct-sessions') {
    if (fixture.onDirect) return fixture.onDirect(method, body, json, url)
    return json(null)
  }
  if (path === '/api/notifications/push' && method === 'GET') return json({ publicKey: '', endpoint: '' })
  if (path === '/api/notifications' && fixture.onNotifications) return fixture.onNotifications(url, method, body, json)
  if (path === '/api/notifications' && fixture.notifications) return json(fixture.notifications)
  if (path === '/api/users/me/browser/status') return json({ is_active: !fixture.resetBrowser })
  if (path === '/api/users/me/browser/profile' && method === 'DELETE') {
    fixture.resetBrowser = true
    return json(null, 204)
  }
  if (path === '/api/users/me') {
    if (method === 'DELETE') {
      if (fixture.ownsRoom) return json({ message: 'Transfer your rooms first' }, 409)
      fixture.deletedAccount = true
      return json(null, 204)
    }
    if (method === 'PATCH') fixture.profile = body
    return json(guest ? match : { ...host, ...fixture.profile })
  }
  if (path === '/api/users/search') {
    const query = url.searchParams.get('q')
    return json({ users: query === 'Mika' ? [match, { ...match, id: '65ebfef0-a6e4-4071-8b12-9271aec852aa', friend_number: 100008 }]
      : query === '#100007' ? [match] : [] })
  }
  if (path === '/api/friends') return json({ friends: fixture.accepted ? [{ friend: { ...friend, friend_number: 100006 } }] : [] })
  if (path === '/api/friends/' + friend.id && method === 'DELETE') {
    fixture.accepted = false
    fixture.removed = true
    return json({ message: 'friend removed' })
  }
  if (path === '/api/friends/requests') return json({
    received: fixture.accepted || fixture.removed ? [] : [{ id: requestId, from_user: friend }],
    sent: fixture.sent ? [{ id: requestId, to_user: match }] : [],
  })
  if (path === '/api/friends/requests/' + requestId + '/accept' && method === 'POST') {
    fixture.accepted = true
    return json({ message: 'accepted' })
  }
  if (path === '/api/friends/requests/' + requestId + '/withdraw' && method === 'POST') {
    fixture.sent = false
    return json({ message: 'withdrawn' })
  }
  if (path === '/api/friends/request' && method === 'POST' && body.to_user_id === match.id) {
    fixture.sent = true
    return json({ id: requestId })
  }
  if (path === '/api/chatrooms/invitations') return json(fixture.joined ? [] : fixture.invitations ?? [])
  if (path === '/api/chatrooms') return json({ chatrooms: (guest && !membership) || (fixture.invitations && !fixture.joined) ? [] : [room] })
  if (path === roomPath + '/call/join' && method === 'POST') {
    fixture.joinAttempts = (fixture.joinAttempts ?? 0) + 1
    return json({ error: 'no_active_call' }, 404)
  }
  if (path === roomPath && method === 'PATCH') fixture.room.name = body.name
  if (path === roomPath) {
    if (fixture.pendingRoom) await fixture.pendingRoom
    return json(room)
  }
  if (path === roomPath + '/regenerate-invite' && method === 'POST') {
    fixture.newCode = 'New_9ysWLqe54P'
    return json({ invite_code: fixture.newCode })
  }
  if (path.startsWith('/api/messages/')) {
    const message = fixture.groupMessages.find(m => m.id === path.split('/')[3])
    if (!message) return json({}, 404)
    if (path.endsWith('/receipts')) return json({ count: 1 })
    if (method === 'PATCH') message.content = body.content
    if (method === 'DELETE') message.is_deleted = true
    return json({})
  }
  if (path === roomPath + '/invite') {
    fixture.inviteRequests++
    return fixture.room.my_role === 'member' ? json({ error: 'forbidden' }, 403) : json({ invite_code: fixture.newCode ?? code })
  }
  if (path === roomPath + '/members') return json({ members: fixture.members })
  if (path === roomPath + '/members/' + match.id && method === 'PATCH' && ['admin', 'member'].includes(body.role)) {
    if (room.my_role !== 'admin') return json({}, 403)
    fixture.members.find(member => member.user.id === match.id).role = body.role
    return json({ message: 'role updated' })
  }
  if (path === roomPath + '/members/' + match.id && method === 'DELETE') {
    fixture.members = fixture.members.filter(member => member.user.id !== match.id)
    return json({})
  }
  if (path === '/api/calls/' + requestId + '/browser/status') return json({ is_active: true })
  if (path === '/api/calls/' + requestId + '/mute/' + match.id) {
    fixture.muted = body.muted
    return json({})
  }
  if (path === '/api/calls/' + requestId + '/kick/' + match.id) {
    fixture.kicked = true
    return json({})
  }
  if (path === roomPath + '/call') return fixture.room.screening_viewers
    ? json({ call: { id: requestId, participants: fixture.kicked ? [] : [{ user_id: match.id, is_muted: !!fixture.muted }] } })
    : json({ error: 'no_active_call' }, 404)
  if (path === roomPath + '/messages') {
    if (method === 'GET') return json({ messages: fixture.groupMessages ?? [] })
    if (fixture.pendingGroupSend) await fixture.pendingGroupSend
    if (fixture.failSend) return json({ error: 'temporarily_unavailable', message: 'Try again.' }, 409)
    fixture.groupSend = body
    const original = fixture.groupMessages.find(message => message.id === body.replyToId)
    const message = { id: crypto.randomUUID(), user_id: host.id, user: host, content: body.content,
      created_at: fixture.messageTime ?? new Date().toISOString(), mentions: body.mentions,
      reply: original && { id: original.id, userId: original.user_id, author: original.user.display_name, content: original.content } }
    fixture.groupMessages.unshift(message)
    return json(message, 201)
  }
  if (path === '/api/chatrooms/join/' + code && method === 'POST') {
    fixture.joined = true
    return json(fixture.room)
  }
  if (path === '/api/friends/' + friend.id + '/messages') {
    if (method === 'GET') return json(fixture.messages)
    if (fixture.pendingDirectSend) await fixture.pendingDirectSend
    if (fixture.failDirectSend) return json({ error: 'temporarily_unavailable', message: 'Try again.' }, 409)
    fixture.directSend = body
    const original = fixture.messages.find(message => message.id === body.replyToId)
    const message = { id: crypto.randomUUID(), author: host.display_name, userId: host.id,
      createdAt: fixture.messageTime ?? new Date().toISOString(), content: body.content,
      reply: original && { id: original.id, userId: original.userId, author: original.author, content: original.content } }
    fixture.messages.push(message)
    return json(message, 201)
  }
  return json({}, 404)
}

export function handleRoomUpgrade(handler) {
  backend.on('upgrade', handler)
  return () => backend.off('upgrade', handler)
}

export async function startSocialPreview(getFixture, serve) {
  previousBucket = process.env.SHIBA_IMAGE_BUCKET
  delete process.env.SHIBA_IMAGE_BUCKET
  backend = createServer((request, response) => void respond(request, response, getFixture()))
  backend.listen(0, '127.0.0.1')
  await once(backend, 'listening')
  previous = process.env.SHIBA_API_URL
  process.env.SHIBA_API_URL = 'http://127.0.0.1:' + backend.address().port
  if (serve) {
    server = await serve(process.env.SHIBA_API_URL)
    return server.origin
  }
  server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  return 'http://127.0.0.1:' + server.httpServer.address().port
}

export async function stopSocialPreview() {
  if (previousBucket !== undefined) process.env.SHIBA_IMAGE_BUCKET = previousBucket
  if (server) await server.close()
  if (backend) backend.close()
  if (previous === undefined) delete process.env.SHIBA_API_URL
  else process.env.SHIBA_API_URL = previous
}
