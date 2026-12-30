import { createHmac } from 'node:crypto'
import { endpoint, json, noContent, privateHeaders, RequestFailure } from '../../lib/private-response.server'
import { httpsPicture } from '../../shared/picture'
import { isRoomId, isInvitePath } from '../../lib/identifiers'
import { backendClient, jsonInput, posted } from '../auth/server/identity.server'
import { z } from 'zod'
import { directCommand, directSession, roomInvitations, moderation, tombstone, contextSchema, addFriendsSchema, callSchema, messageSchema, roomSchema, type LiveRoom } from './room-contracts'
import { roomEventStream } from './live-api-events.server'

const invalid = (message: string) => new RequestFailure(400, message, 'invalid_request')
const unavailable = () => new RequestFailure(502, 'The room service is unavailable.', 'unavailable')

const backendRoom = roomSchema.pick({ id: true, name: true }).extend({
  icon_url: z.string().nullish(),
  description: roomSchema.shape.description.nullable(),
  my_role: roomSchema.shape.role.optional(),
  member_count: roomSchema.shape.memberCount,
  presence_unavailable: roomSchema.shape.presenceUnavailable,
  screening_state: roomSchema.shape.screeningState,
  screening_host_id: roomSchema.shape.screeningHostId,
  screening_viewers: roomSchema.shape.screeningViewers,
})
const person = z.object({ display_name: z.string(), avatar_url: z.string().nullish() })
const member = z.object({ user: person.extend({ id: z.string() }), role: roomSchema.shape.role.optional() })
  .transform(({ user, role }) => ({ id: user.id, name: user.display_name, portrait: httpsPicture(user.avatar_url), role }))
const backendMessage = messageSchema.pick({ id: true, content: true, reply: true, mentions: true }).extend({
  user_id: messageSchema.shape.userId, user: person, created_at: messageSchema.shape.createdAt,
}).transform(({ user_id, user, created_at, ...message }) => ({
  ...message, userId: user_id, author: user.display_name, portrait: httpsPicture(user.avatar_url), createdAt: created_at,
}))
const activeCall = z.object({ call: z.object({ id: callSchema.shape.callId, browser_revision: z.string().optional(), browser_container: z.object({ pod_name: z.string(), attempt_id: z.uuid().optional() }).nullish() }) })
const admission = activeCall.extend({
  token: callSchema.shape.token, livekit_url: callSchema.shape.url, admission_id: callSchema.shape.admissionId,
}).transform(({ call, token, livekit_url, admission_id }) => ({
  callId: call.id, admissionId: admission_id, token, url: process.env.SHIBA_PUBLIC_LIVEKIT_URL || livekit_url,
  browserPod: call.browser_container ? call.browser_container.pod_name : undefined,
  browserAttempt: call.browser_container ? call.browser_container.attempt_id : undefined,
}))
const messageEntry = z.union([tombstone, backendMessage])
const history = z.object({ messages: z.array(messageEntry).nullable() }).transform(({ messages }) => (messages ?? []).reverse())
const visibleHistory = history.transform(entries => entries.filter(message => !('is_deleted' in message)))
const directPage = z.array(messageSchema)
const digest = z.base64url().length(43)
const invite = z.object({ invite_code: z.string().min(1) }).transform(result => result.invite_code)
const roster = z.object({ members: z.array(member) }).transform(result => result.members)
const rooms = z.object({ chatrooms: z.array(backendRoom) }).transform(result => result.chatrooms.map(room => readRoom(room)))
const callDetails = z.object({ call: z.object({ id: moderation.shape.id, participants: moderation.shape.participants.optional() }) })
const browserStatus = z.object({ is_active: z.boolean() })
const startupStatus = browserStatus.extend({
  chatroom_id: z.uuid().optional(),
  container: z.object({
    call_id: z.uuid(), phase: z.string(), attempt_id: z.uuid().optional(), profile_unavailable: z.boolean().optional(),
  }).nullish(),
})
const terminalPhase = (phase: string) => phase === 'Failed' || phase === 'Succeeded' || phase === 'Expired'
const browserStartup = z.object({ call: z.object({
  id: z.uuid(), browser_container: z.object({ phase: z.string().nullish() }).nullish(),
}) }).transform(({ call }) => {
  const phase = call.browser_container && call.browser_container.phase
  return { callId: call.id, terminal: !!phase && terminalPhase(phase) }
})
const receiptCount = z.object({ count: z.number().int().nonnegative() }).transform(result => result.count)
const friends = z.array(z.uuid()).min(1).max(50)
const uuid = z.uuid()
const remove = { method: 'DELETE' }

function required<T>(schema: z.ZodType<T>, value: unknown, issue: string) {
  const result = schema.safeParse(value)
  if (!result.success) throw invalid(issue)
  return result.data
}

const issueBody = z.object({ error: z.string().optional(), message: z.string().optional() })

function readRoom(room: z.infer<typeof backendRoom>, role = room.my_role): LiveRoom {
  if (!role) throw unavailable()
  return { id: room.id, name: room.name, role, description: room.description ?? undefined,
    portrait: httpsPicture(room.icon_url),
    memberCount: room.member_count, presenceUnavailable: room.presence_unavailable,
    screeningHostId: room.screening_host_id,
    screeningState: room.screening_state, screeningViewers: room.screening_viewers || undefined }
}

const { read: backend, discard, open } = backendClient(async (response, path) => {
  const { status } = response
  if (status === 304) throw unavailable()
  if (status === 401) return new RequestFailure(401, 'Sign in to use a live room.', 'sign_in_required')
  const { error, message } = issueBody.safeParse(await response.json().catch(() => null)).data ?? {}
  if (status === 503 && error === 'call_busy' && path.includes('/call/'))
    return new RequestFailure(503, 'The call is busy. Please try again.', error)
  if (status < 500) return new RequestFailure(status, message || 'The room request failed.', error ?? 'room_error')
  if (status === 503 && error === 'browser_unavailable' && (path.endsWith('/browser/start') || path.endsWith('/browser/stop')))
    return new RequestFailure(503, 'Could not confirm the browser operation. Check the call before trying again.', error)
  if (path.endsWith('/call/start') && message && message.startsWith('failed to create livekit room:'))
    return new RequestFailure(503, 'The backend could not reach LiveKit. Check the SFU and retry.', 'sfu_unavailable')
  return unavailable()
})

async function readHistory<T>(request: Request, path: string, schema: z.ZodType<T>, canonical: string) {
  const search = new URL(request.url).search
  const offered = request.headers.get('If-None-Match')
  const scoped = search === canonical
  const tag = scoped && offered && offered.startsWith('W/"') && offered.endsWith('"') &&
    digest.safeParse(offered.slice(3, -1)).success ? offered : undefined
  const { response, access } = await open(path, tag)
  if (response.status === 304 && tag) return new Response(null, { status: 304, headers: { ...privateHeaders, ETag: tag } })
  const bytes = new Uint8Array(await response.arrayBuffer())
  const scope = scoped ? 'history-v2:' + path : 'history-v1:' + search
  const version = createHmac('sha256', access).update(scope).update('\0').update(bytes).digest('base64url')
  const headers = { ...privateHeaders, ETag: 'W/"' + version + '"' }
  if (offered === headers.ETag) return new Response(null, { status: 304, headers })
  const page = schema.parse(JSON.parse(new TextDecoder().decode(bytes)))
  return Response.json(page, { headers })
}

async function change(path: string, options = posted()) {
  await discard(path, options)
  return noContent()
}

export async function roomForMember(id: string): Promise<LiveRoom | null> {
  if (!isRoomId(id)) return null
  try {
    return readRoom(await backend('/api/chatrooms/' + id, backendRoom))
  } catch (error) {
    if (error instanceof RequestFailure && (error.status === 403 || error.status === 404)) return null
    throw error
  }
}

async function input(request: Request) {
  const data = await jsonInput(request, () => invalid('A JSON request is required.'), 'forbidden')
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
  const issue = 'Invalid reply or mention.'
  const context = required(contextSchema, values, issue)
  if (direct && context.mentions && context.mentions.length) throw invalid(issue)
  return posted({ content, ...context })
}

async function dispatch(request: Request) {
  const params = new URL(request.url).searchParams
  const action = params.get('action')
  const values = request.method === 'POST' ? await input(request) : undefined
  if (action === 'session') {
    const options = values ? posted(required(directCommand, values, 'Invalid call action.')) : undefined
    const watching = params.get('room')
    const query = !values && watching && isRoomId(watching) ? '?watching=' + watching : ''
    return backend('/api/direct-sessions' + query, directSession, options)
  }
  if (action === 'direct-history' || action === 'direct-send') {
    const peer = params.get('peer')
    if (!peer || !isRoomId(peer)) throw invalid('Select a valid friend.')
    const path = '/api/friends/' + peer + '/messages'
    if (action === 'direct-history' && !values) return readHistory(request, path, directPage, '?action=direct-history&peer=' + peer)
    if (action === 'direct-send' && values) return json(await backend(path, messageSchema, messageInput(values, true)), 201)
    throw invalid('Unknown chat operation.')
  }

  const base = '/api/chatrooms'
  if (!values && action === 'invitations') {
    const origin = process.env.SHIBA_PUBLIC_ORIGIN || new URL(request.url).origin
    return backend(base + '/invitations?' + new URLSearchParams({ origin }), roomInvitations)
  }
  if (!values && action === 'rooms') return backend(base, rooms)
  if (values && action === 'create') {
    const name = textInput(values.name, 100, 'room name')
    return json(readRoom(await backend(base, backendRoom, posted({ name })), 'admin'), 201)
  }
  if (values && action === 'join') {
    const path = '/join/' + textInput(values.inviteCode, 64, 'invite code')
    if (!isInvitePath(path)) throw invalid('Enter a valid invite code.')
    return readRoom(await backend(base + path, backendRoom, posted()))
  }

  const id = params.get('room')
  if (!id || !isRoomId(id)) throw invalid('Select a valid room.')
  const room = base + '/' + id
  const callPath = room + '/call'
  if (!values) {
    if (action === 'browser-startup') {
      const callId = params.get('callId')
      if (callId === null) return backend(callPath, browserStartup)
      if (!isRoomId(callId)) throw invalid('Select a valid call.')
      const status = await backend('/api/calls/' + callId + '/browser/status', startupStatus)
      if (!status.chatroom_id) return backend(callPath, browserStartup)
      const { container } = status
      if (status.chatroom_id !== id || (container && container.call_id !== callId))
        throw invalid('This call is no longer active.')
      const phase = container && container.phase
      return {
        callId,
        terminal: !status.is_active && (!container || terminalPhase(container.phase)),
        attempt: container ? container.attempt_id : undefined,
        profileUnavailable: container ? container.profile_unavailable : undefined,
        delayed: status.is_active && (phase === 'Delayed' || phase === 'Unschedulable'),
      }
    }
    if (action === 'invite' && request.method === 'GET') return backend(room + '/invite', invite)
    if (action === 'members') return backend(room + '/members', roster)
    if (action === 'history') {
      const page = params.get('deleted') === '1' ? history : visibleHistory
      return readHistory(request, room + '/messages', page, '?action=history&room=' + id + '&deleted=1')
    }
    if (action === 'events') return roomEventStream(id, await discard(room), request.signal)
    if (action === 'moderation') {
      const { call } = await backend(callPath, callDetails)
      const status = await backend('/api/calls/' + call.id + '/browser/status', browserStatus)
      return { id: call.id, browser: status.is_active, participants: call.participants ?? [] }
    }
    if (action === 'call') {
      try {
        return (await backend(callPath, activeCall)).call.id
      } catch (error) {
        if (error instanceof RequestFailure && error.status === 404 && error.code === 'no_active_call') return null
        throw error
      }
    }
    throw invalid('Unknown room operation.')
  }

  if (!action || !Object.hasOwn(commands, action)) throw invalid('Unknown room operation.')
  return commands[action](room, values)
}

type Command = (room: string, values: Record<string, unknown>) => Promise<unknown>

const message = (id: unknown) => '/api/messages/' + required(uuid, id, 'Select a valid message.')
const memberPath = (room: string, id: unknown) => room + '/members/' + required(uuid, id, 'Choose a valid room member.')
const participant = (id: unknown) => required(uuid, id, 'Choose a valid participant.')

function admit(action: 'start' | 'join'): Command {
  return (room, { includeAdmission }) => backend(room + '/call/' + action, admission, {
    ...posted(), headers: includeAdmission === true ? { 'X-Call-Admission': '1' } : {},
  })
}

function control(run: (call: {
  path: string; memberId: unknown; room: string; revision?: string; currentAttempt?: string
}, body: Record<string, unknown>) => Promise<Response>): Command {
  return async (room, body) => {
    const { callId, memberId } = body
    if (typeof callId !== 'string' || !isRoomId(callId)) throw invalid('Select a valid call.')
    const { call } = await backend(room + '/call', activeCall)
    if (call.id !== callId) throw invalid('This call is no longer active.')
    return run({
      path: '/api/calls/' + call.id, memberId, room, revision: call.browser_revision,
      currentAttempt: call.browser_container ? call.browser_container.attempt_id : undefined,
    }, body)
  }
}

const commands: Record<string, Command> = {
  send: async (room, body) => json(await backend(room + '/messages', backendMessage, messageInput(body)), 201),
  'regenerate-invite': room => backend(room + '/regenerate-invite', invite, posted()),
  'read-message': (_, { messageId }) => change(message(messageId) + '/read'),
  receipts: (_, { messageId }) => backend(message(messageId) + '/receipts', receiptCount),
  'delete-message': (_, { messageId }) => change(message(messageId), remove),
  'edit-message': (_, { messageId, content }) => change(message(messageId), posted({ content: textInput(content, 4000, 'message') }, 'PATCH')),
  'delete-room': room => change(room, remove),
  'leave-room': (room, { memberId }) => {
    if (memberId !== undefined) throw invalid('Promote an admin before leaving.')
    return change(room + '/leave', posted({}))
  },
  'update-room': (room, { portrait, name }) => {
    if (name !== undefined || portrait === undefined) name = textInput(name, 100, 'room name')
    if (portrait !== undefined) {
      const url = typeof portrait === 'string' && portrait.length <= 2048 && URL.parse(portrait)
      if (!url || url.protocol !== 'https:' || url.username || url.password) throw invalid('Choose a valid room picture.')
    }
    return change(room, posted({ name, icon_url: portrait }, 'PATCH'))
  },
  'ban-member': (room, body) => change(memberPath(room, body.memberId) + '/ban'),
  'remove-member': (room, body) => change(memberPath(room, body.memberId), remove),
  'promote-member': (room, body) => change(memberPath(room, body.memberId), posted({ role: 'admin' }, 'PATCH')),
  'demote-member': (room, body) => change(memberPath(room, body.memberId), posted({ role: 'member' }, 'PATCH')),
  'add-friends': (room, { friendIds }) => {
    const ids = required(friends, friendIds, 'Select between 1 and 50 friends.')
    return backend(room + '/members', addFriendsSchema, posted({ friend_ids: [...new Set(ids)] }))
  },
  'start-call': admit('start'),
  'join-call': admit('join'),
  'leave-call': (room, { callId, admissionId }) => {
    const path = room + '/call/leave'
    if (callId === undefined && admissionId === undefined) return change(path)
    const headers = new Headers()
    if (admissionId !== undefined)
      headers.set('X-Call-Admission-ID', required(callSchema.shape.admissionId.unwrap(), admissionId, 'Invalid call admission.'))
    return change(path + '?call_id=' + required(uuid, callId, 'Select a valid call.'), { ...posted(), headers })
  },
  'end-call': control(({ room }) => change(room + '/call/end')),
  'screening-changed': (_, { callId }) => change('/api/calls/' + required(uuid, callId, 'Select a valid call.') + '/presence'),
  'start-browser': control(async ({ path, revision }, { includeAttempt }) => {
    const options: RequestInit = { ...posted(), headers: revision ? { 'X-Browser-Revision': revision } : {} }
    if (includeAttempt !== true) return change(path + '/browser/start', options)
    const result = await backend(path + '/browser/start', z.object({
      container: z.object({ attempt_id: z.uuid().optional() }).optional(),
    }), options)
    return result.container && result.container.attempt_id ? json(result.container.attempt_id) : noContent()
  }),
  'stop-browser': control(({ path, currentAttempt }, { attempt }) => {
    const target = attempt === undefined ? currentAttempt : required(uuid, attempt, 'Invalid browser session.')
    if (currentAttempt && target !== currentAttempt)
      throw new RequestFailure(409, 'The shared browser changed. Check it before stopping it.', 'browser_changed')
    return change(path + '/browser/stop', {
      ...posted(), headers: target ? { 'X-Browser-Attempt': target } : {},
    })
  }),
  kick: control(({ path, memberId }) => change(path + '/kick/' + participant(memberId))),
  mute: control(({ path, memberId }) => change(path + '/mute/' + participant(memberId), posted({ muted: true }))),
  unmute: control(({ path, memberId }) => change(path + '/mute/' + participant(memberId), posted({ muted: false }))),
}

export const handleRoomRequest = endpoint(dispatch, unavailable)
