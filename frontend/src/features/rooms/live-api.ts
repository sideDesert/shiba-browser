import { z } from 'zod'
import { api } from '../../lib/api'
import { directCommand, directSession, roomInvitations, moderation, tombstone, type MessageContext, addFriendsSchema, callSchema, roomMemberSchema, messageSchema, roomSchema } from './room-contracts'

export { ApiError as LiveApiError } from '../../lib/api'

export type { LiveRoom, LiveMessage } from './room-contracts'

type RoomChange = 'ready' | 'offline' | 'messages' | 'browser' | 'membership' | 'room-deleted'

const groupPage = z.array(z.union([messageSchema, tombstone]))
const directPage = z.array(messageSchema)

function endpoint(action: string, id?: string) {
  const search = new URLSearchParams({ action })
  if (action.startsWith('direct-')) search.set('peer', id ?? '')
  else if (id) search.set('room', id)
  return '/api/rooms?' + search
}

const query = <T>(action: string, schema: z.ZodType<T>) => (id: string, signal?: AbortSignal) =>
  api.get(endpoint(action, id), schema, { signal })
const command = (action: string, id: string, body: Record<string, string> = {}) =>
  api.post(endpoint(action, id), body, z.void())
const send = (action: string) => (id: string, content: string, context?: MessageContext) =>
  api.post(endpoint(action, id), { content, ...context }, messageSchema)

export const liveApi = {
  directSession: (signal: AbortSignal, watching?: string) => api.get(endpoint('session', watching), directSession, { signal }),
  changeDirect: (body: z.infer<typeof directCommand>) =>
    api.post(endpoint('session'), body, directSession,
      body.action === 'end' ? { keepalive: true, signal: AbortSignal.timeout(10_000) } : undefined),
  moderation: query('moderation', moderation),
  manageCall: (id: string, callId: string, action: 'end-call' | 'mute' | 'unmute' | 'kick', memberId?: string) =>
    command(action, id, memberId ? { callId, memberId } : { callId }),
  regenerateInvite: (id: string) => api.post(endpoint('regenerate-invite', id), {}, z.string().min(1)),
  changeMessage: (id: string, messageId: string, action: 'edit' | 'delete' | 'read', content: string) =>
    command(action + '-message', id, action === 'edit' ? { messageId, content } : { messageId }),
  receipts: (id: string, messageId: string) => api.post(endpoint('receipts', id), { messageId }, z.number()),
  getInviteCode: query('invite', z.string().min(1)),
  invitations: (signal?: AbortSignal) => api.get(endpoint('invitations'), roomInvitations, { signal }),
  listRooms: (signal?: AbortSignal) => api.get(endpoint('rooms'), z.array(roomSchema), { signal }),
  roomMembers: query('members', z.array(roomMemberSchema)),
  updateRoom: (id: string, changes: { name: string } | { portrait: string }) => command('update-room', id, changes),
  exitRoom: (id: string, action: 'leave' | 'delete') => command(action + '-room', id),
  changeMember: (id: string, memberId: string, action: 'ban' | 'remove' | 'promote' | 'demote') =>
    command(action + '-member', id, { memberId }),
  addFriends: (id: string, friendIds: string[]) => api.post(endpoint('add-friends', id), { friendIds }, addFriendsSchema),
  createRoom: (name: string) => api.post(endpoint('create'), { name }, roomSchema),
  joinRoom: (inviteCode: string) => api.post(endpoint('join'), { inviteCode }, roomSchema),
  directHistory: (id: string, signal?: AbortSignal, previous?: z.infer<typeof directPage>) =>
    api.getValidated(endpoint('direct-history', id), directPage, previous, { signal }),
  directSend: send('direct-send'),
  history: (id: string, signal?: AbortSignal, previous?: z.infer<typeof groupPage>) =>
    api.getValidated(endpoint('history', id) + '&deleted=1', groupPage, previous, { signal }),
  send: send('send'),
  activeCall: query('call', z.string().nullable()),
  browserStartup: (id: string, callId: string, signal: AbortSignal) =>
    api.get(endpoint('browser-startup', id) + '&callId=' + encodeURIComponent(callId),
      z.object({
        callId: z.uuid(), terminal: z.boolean(), delayed: z.boolean().optional(),
        attempt: z.uuid().optional(), profileUnavailable: z.boolean().optional(),
      }), { signal }),
  joinCall: (id: string) => api.post(endpoint('join-call', id), { includeAdmission: true }, callSchema),
  startCall: (id: string) => api.post(endpoint('start-call', id), { includeAdmission: true }, callSchema),
  screeningChanged: (id: string, callId: string) => command('screening-changed', id, { callId }),
  startBrowser: (id: string, callId: string) =>
    api.post(endpoint('start-browser', id), { callId, includeAttempt: true }, z.uuid().optional()),
  stopBrowser: (id: string, callId: string, attempt?: string) =>
    command('stop-browser', id, attempt ? { callId, attempt } : { callId }),
  leaveCall: (id: string, callId: string, signal: AbortSignal, admissionId?: string) =>
    api.post(endpoint('leave-call', id), admissionId ? { callId, admissionId } : { callId }, z.void(), { keepalive: true, signal }),
  subscribe(roomId: string, onChange: (change: RoomChange) => void) {
    const events = new EventSource(endpoint('events', roomId))
    events.onmessage = ({ data }) => {
      if (data === 'ready' || data === 'messages' || data === 'browser' || data === 'membership' || data === 'room-deleted') onChange(data)
    }
    events.onerror = () => onChange('offline')
    return () => events.close()
  },
}
