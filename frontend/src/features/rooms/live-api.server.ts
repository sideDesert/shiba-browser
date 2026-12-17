import { httpsPicture } from '../../shared/picture'
import { isRoomId, tokenCharacters } from '../../lib/identifiers'
import { authorizedBackend, isSameOrigin, requestBackend } from '../auth/server/identity.server'
import { z } from 'zod'
import { contextSchema, addFriendsSchema, callSchema, messageSchema, roomSchema, type LiveMessage, type LiveRoom } from './room-contracts'
import { roomEventStream } from './live-api-events.server'

class RoomFailure extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message) }
}

const denied = () => new RoomFailure(401, 'sign_in_required', 'Sign in to use a live room.')
const invalid = (message: string) => new RoomFailure(400, 'invalid_request', message)
const unavailable = () => new RoomFailure(502, 'unavailable', 'The room service is unavailable.')
const cacheHeaders = { 'Cache-Control': 'private, no-store' }

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: cacheHeaders })
}

const backendRoom = z.object({
  id: roomSchema.shape.id,
  name: roomSchema.shape.name,
  icon_url: z.string().nullish(),
  description: roomSchema.shape.description.nullable(),
  my_role: roomSchema.shape.role.optional(),
  member_count: roomSchema.shape.memberCount,
  presence_unavailable: roomSchema.shape.presenceUnavailable,
  screening_viewers: roomSchema.shape.screeningViewers,
})
const backendPerson = z.object({ id: z.string(), display_name: z.string(), avatar_url: z.string().nullish() })
const peopleEntries = z.array(z.object({ user: backendPerson, role: roomSchema.shape.role.optional() }))
const backendMessage = z.object({
  id: messageSchema.shape.id,
  user_id: messageSchema.shape.userId,
  user: z.object({ display_name: messageSchema.shape.author, avatar_url: z.string().nullish() }),
  created_at: messageSchema.shape.createdAt,
  content: messageSchema.shape.content,
  reply: messageSchema.shape.reply, mentions: messageSchema.shape.mentions,
})
const activeCall = z.object({ call: z.object({ id: callSchema.shape.callId }) })
const admission = activeCall.extend({ token: callSchema.shape.token, livekit_url: callSchema.shape.url })
const messageEntry = z.union([z.object({ is_deleted: z.literal(true) }), backendMessage])
const history = z.object({ messages: z.array(messageEntry).nullable() })
const issueBody = z.object({ error: z.string().optional(), message: z.string().optional() })

function readRoom(room: z.infer<typeof backendRoom>, role = room.my_role): LiveRoom {
  if (!role) throw unavailable()
  return { id: room.id, name: room.name, role, description: room.description ?? undefined,
    portrait: httpsPicture(room.icon_url),
    memberCount: room.member_count, presenceUnavailable: room.presence_unavailable, screeningViewers: room.screening_viewers || undefined }
}

function cinemaPerson({ id, display_name, avatar_url }: z.infer<typeof backendPerson>) {
  return { id, name: display_name, portrait: httpsPicture(avatar_url) }
}

function readMessage(message: z.infer<typeof backendMessage>): LiveMessage {
  return {
    id: message.id, userId: message.user_id, author: message.user.display_name,
    content: message.content, reply: message.reply, mentions: message.mentions, createdAt: message.created_at,
    portrait: httpsPicture(message.user.avatar_url),
  }
}

async function authorized(path: string, options: RequestInit = {}, verifiedAccess?: string) {
  const { response, access } = verifiedAccess
    ? { response: await requestBackend(path, { headers: { Authorization: 'Bearer ' + verifiedAccess } }), access: verifiedAccess }
    : await authorizedBackend(path, options)
  if (response.status === 401) throw denied()
  if (!response.ok) {
    const error = issueBody.safeParse(await response.json().catch(() => null)).data ?? {}
    if (response.status >= 500) {
      if (path.endsWith('/call/start') && typeof error.message === 'string' && error.message.startsWith('failed to create livekit room:')) {
        throw new RoomFailure(503, 'sfu_unavailable', 'The backend could not reach LiveKit. Check the SFU and retry.')
      }
      throw unavailable()
    }
    throw new RoomFailure(response.status, error.error ?? 'room_error',
      error.message || 'The room request failed.')
  }
  if (!access) throw denied()
  return { response, access }
}

async function releaseBackendResponse(path: string, options?: RequestInit) {
  const { response, access } = await authorized(path, options)
  if (response.body) await response.body.cancel()
  return access
}

const noContent = () => new Response(null, { status: 204, headers: cacheHeaders })

function posted(body?: Record<string, unknown>): RequestInit {
  return { method: 'POST', body: body ? JSON.stringify(body) : undefined }
}

async function backend<T>(path: string, schema: z.ZodType<T>, options?: RequestInit, verifiedAccess?: string): Promise<T> {
  const { response } = await authorized(path, options, verifiedAccess)
  return schema.parse(await response.json())
}

export async function roomForMember(id: string): Promise<LiveRoom | null> {
  if (!isRoomId(id)) return null
  try {
    return readRoom(await backend('/api/chatrooms/' + id, backendRoom))
  } catch (error) {
    if (error instanceof RoomFailure && (error.status === 403 || error.status === 404)) return null
    throw error
  }
}

async function input(request: Request) {
  if (!isSameOrigin(request)) {
    throw new RoomFailure(403, 'forbidden', 'A same-origin request is required.')
  }
  if ((request.headers.get('content-type') ?? '').split(';')[0] !== 'application/json') {
    throw invalid('A JSON request is required.')
  }
  const data = await request.json().catch(() => null)
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid('Invalid request body.')
  return data as Record<string, unknown>
}

function textInput(value: unknown, limit: number, label: string) {
  if (typeof value !== 'string' || !value.trim() || new TextEncoder().encode(value.trim()).length > limit) {
    throw invalid('Enter a valid ' + label + '.')
  }
  return value.trim()
}

function messageInput(values: Record<string, unknown>, direct = false) {
  const content = textInput(values.content, 4000, 'message')
  const context = contextSchema.safeParse(values)
  if (!context.success || (direct && context.data.mentions && context.data.mentions.length)) throw invalid('Invalid reply or mention.')
  return posted({ content, ...context.data })
}

async function dispatch(request: Request) {
  const url = new URL(request.url)
  const action = url.searchParams.get('action')
  const values = request.method === 'POST' ? await input(request) : undefined

  if (action === 'rooms' && !values) {
    const { chatrooms } = await backend('/api/chatrooms', z.object({ chatrooms: z.array(backendRoom) }))
    return json(chatrooms.map(room => readRoom(room)))
  }
  if (action === 'create' && values) {
    const name = textInput(values.name, 100, 'room name')
    return json(readRoom(await backend('/api/chatrooms', backendRoom, posted({ name })), 'master'), 201)
  }
  if (action === 'join' && values) {
    const code = textInput(values.inviteCode, 64, 'invite code')
    if (!code || !Array.from(code).every(letter => tokenCharacters.includes(letter))) throw invalid('Enter a valid invite code.')
    return json(readRoom(await backend('/api/chatrooms/join/' + code, backendRoom, posted())))
  }

  if (action === 'direct-history' || action === 'direct-send') {
    const peer = url.searchParams.get('peer')
    if (!peer || !isRoomId(peer)) throw invalid('Select a valid friend.')
    const path = '/api/friends/' + peer + '/messages'
    if (action === 'direct-history' && !values) return json(await backend(path, z.array(messageSchema)))
    if (action === 'direct-send' && values) {
      return json(await backend(path, messageSchema, messageInput(values, true)), 201)
    }
    throw invalid('Unknown chat operation.')
  }

  const id = url.searchParams.get('room')
  if (!id || !isRoomId(id)) throw invalid('Select a valid room.')
  const room = '/api/chatrooms/' + id

  if (action === 'invite' && request.method === 'GET') {
    const result = await backend(room + '/invite', z.object({ invite_code: z.string().min(1) }))
    return json(result.invite_code)
  }
  if (action === 'update-room' && values) {
    const name = values.name === undefined && values.portrait !== undefined ? undefined : textInput(values.name, 100, 'group name')
    const portrait = values.portrait
    const url = typeof portrait === 'string' && URL.parse(portrait)
    if (portrait !== undefined && (typeof portrait !== 'string' || portrait.length > 2048 || !url || url.protocol !== 'https:' || url.username || url.password)) {
      throw invalid('Choose a valid group picture.')
    }
    await releaseBackendResponse(room, { method: 'PATCH', body: JSON.stringify({ name, icon_url: portrait }) })
    return noContent()
  }
  if ((action === 'transfer-host' || action === 'leave-room') && values) {
    const selected = z.uuid().optional().safeParse(values.memberId)
    if (!selected.success || (action === 'transfer-host' && !selected.data)) throw invalid('Choose a valid room member.')
    const path = room + (action === 'transfer-host' ? '/transfer-master' : '/leave-with-host')
    await releaseBackendResponse(path, posted(selected.data ? { new_master_id: selected.data } : {}))
    return noContent()
  }
  if (action === 'delete-room' && values) {
    await releaseBackendResponse(room, { method: 'DELETE' })
    return noContent()
  }
  if ((action === 'remove-member' || action === 'promote-member') && values) {
    const member = z.uuid().safeParse(values.memberId)
    if (!member.success) throw invalid('Choose a valid room member.')
    await releaseBackendResponse(room + '/members/' + member.data, action === 'promote-member'
      ? { method: 'PATCH', body: JSON.stringify({ role: 'admin' }) }
      : { method: 'DELETE' })
    return noContent()
  }
  if (action === 'add-friends' && values) {
    const friends = z.array(z.uuid()).min(1).max(50).safeParse(values.friendIds)
    if (!friends.success) throw invalid('Select between 1 and 50 friends.')
    return json(await backend(room + '/members', addFriendsSchema, posted({ friend_ids: [...new Set(friends.data)] })))
  }
  if (action === 'members' && !values) {
    const { members } = await backend(room + '/members', z.object({ members: peopleEntries }))
    return json(members.map(entry => ({ ...cinemaPerson(entry.user), role: entry.role })))
  }
  if (action === 'history' && !values) {
    const { messages } = await backend(room + '/messages', history)
    return json((messages ?? []).reverse().flatMap(message => 'is_deleted' in message ? [] : [readMessage(message)]))
  }
  if (action === 'cinema-people' && !values) {
    const access = await releaseBackendResponse(room)
    const [{ members }, screening] = await Promise.all([
      backend(room + '/members', z.object({ members: peopleEntries }), undefined, access),
      backend(room + '/call', z.object({ call: z.object({ participants: peopleEntries.optional() }) }), undefined, access).catch(error => {
        if (error instanceof RoomFailure && error.status === 404 && error.code === 'no_active_call') return null
        throw error
      }),
    ])
    const rolesById = new Map(members.map(({ user, role }) => [user.id, role]))
    const participants = screening && screening.call.participants
    const viewers = (participants ?? []).map(({ user }) => ({ ...cinemaPerson(user), role: rolesById.get(user.id) }))
    const watching = new Set(viewers.map(person => person.id))
    return json([
      { label: 'In screening', members: viewers },
      { label: 'Room members', members: members.filter(({ user }) => !watching.has(user.id)).map(({ user, role }) => ({ ...cinemaPerson(user), role })) },
    ])
  }
  if (action === 'send' && values) {
    return json(readMessage(await backend(room + '/messages', backendMessage, messageInput(values))), 201)
  }
  if (action === 'events' && !values) {
    const access = await releaseBackendResponse(room)
    return roomEventStream(id, access, request.signal)
  }
  if (action === 'call' && !values) {
    try {
      const { call } = await backend(room + '/call', activeCall)
      return json(call.id)
    } catch (error) {
      if (error instanceof RoomFailure && error.status === 404 && error.code === 'no_active_call') return json(null)
      throw error
    }
  }
  if ((action === 'start-call' || action === 'join-call') && values) {
    const result = await backend(room + '/call/' + (action === 'start-call' ? 'start' : 'join'), admission, posted())
    const url = process.env.SHIBA_PUBLIC_LIVEKIT_URL || result.livekit_url
    return json({ callId: result.call.id, token: result.token, url })
  }
  if ((action === 'start-browser' || action === 'stop-browser') && values) {
    const callId = values.callId
    if (typeof callId !== 'string' || !isRoomId(callId)) throw invalid('Select a valid call.')
    const { call } = await backend(room + '/call', activeCall)
    if (call.id !== callId) throw invalid('This call is no longer active.')
    await releaseBackendResponse('/api/calls/' + callId + '/browser/' + (action === 'start-browser' ? 'start' : 'stop'), posted())
    return noContent()
  }
  if (action === 'leave-call' && values) {
    await releaseBackendResponse(room + '/call/leave', posted())
    return noContent()
  }
  throw invalid('Unknown room operation.')
}

export async function handleRoomRequest(request: Request) {
  try {
    return await dispatch(request)
  } catch (error) {
    const failure = error instanceof RoomFailure ? error : unavailable()
    return json({ code: failure.code, message: failure.message }, failure.status)
  }
}
