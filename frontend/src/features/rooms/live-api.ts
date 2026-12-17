import { z } from 'zod'
import { api } from '../../lib/api'
import { type MessageContext, addFriendsSchema, callSchema, cinemaPeopleSchema, roomMemberSchema, messageSchema, roomSchema } from './room-contracts'

export { ApiError as LiveApiError } from '../../lib/api'

export type { LiveRoom, LiveMessage } from './room-contracts'

export type RoomChange = 'messages' | 'browser' | 'membership' | 'room-deleted'

function endpoint(action: string, roomId?: string) {
  const search = new URLSearchParams({ action })
  if (roomId) search.set('room', roomId)
  return '/api/rooms?' + search
}

export const liveApi = {
  getInviteCode: (roomId: string, signal: AbortSignal) => api.get(endpoint('invite', roomId), z.string().min(1), { signal }),
  listRooms: (signal?: AbortSignal) => api.get(endpoint('rooms'), z.array(roomSchema), { signal }),
  cinemaPeople: (roomId: string, signal: AbortSignal) => api.get(endpoint('cinema-people', roomId), cinemaPeopleSchema, { signal }),
  roomMembers: (roomId: string, signal: AbortSignal) => api.get(endpoint('members', roomId), z.array(roomMemberSchema), { signal }),
  updateRoom: (roomId: string, changes: { name: string } | { portrait: string }) => api.post(endpoint('update-room', roomId), changes, z.void()),
  transferHost: (roomId: string, memberId: string) => api.post(endpoint('transfer-host', roomId), { memberId }, z.void()),
  leaveRoom: (roomId: string, memberId?: string) => api.post(endpoint('leave-room', roomId), memberId ? { memberId } : {}, z.void()),
  deleteRoom: (roomId: string) => api.post(endpoint('delete-room', roomId), {}, z.void()),
  promoteMember: (roomId: string, memberId: string) => api.post(endpoint('promote-member', roomId), { memberId }, z.void()),
  removeMember: (roomId: string, memberId: string) => api.post(endpoint('remove-member', roomId), { memberId }, z.void()),
  addFriends: (roomId: string, friendIds: string[]) => api.post(endpoint('add-friends', roomId), { friendIds }, addFriendsSchema),
  createRoom: (name: string) => api.post(endpoint('create'), { name }, roomSchema),
  joinRoom: (inviteCode: string) => api.post(endpoint('join'), { inviteCode }, roomSchema),
  directHistory: (peer: string, signal: AbortSignal) => api.get('/api/rooms?' + new URLSearchParams({ action: 'direct-history', peer }), z.array(messageSchema), { signal }),
  directSend: (peer: string, content: string, context?: MessageContext) => api.post('/api/rooms?' + new URLSearchParams({ action: 'direct-send', peer }), { content, ...context }, messageSchema),
  history: (roomId: string, signal?: AbortSignal) => api.get(endpoint('history', roomId), z.array(messageSchema), { signal }),
  send: (roomId: string, content: string, context?: MessageContext) => api.post(endpoint('send', roomId), { content, ...context }, messageSchema),
  activeCall: (roomId: string, signal?: AbortSignal) => api.get(endpoint('call', roomId), z.string().nullable(), { signal }),
  joinCall: (roomId: string) => api.post(endpoint('join-call', roomId), {}, callSchema),
  startCall: (roomId: string) => api.post(endpoint('start-call', roomId), {}, callSchema),
  startBrowser: (roomId: string, callId: string) => api.post(endpoint('start-browser', roomId), { callId }, z.void()),
  stopBrowser: (roomId: string, callId: string) => api.post(endpoint('stop-browser', roomId), { callId }, z.void()),
  leaveCall: (roomId: string) => api.post(endpoint('leave-call', roomId), {}, z.void()),
  subscribe(roomId: string, onChange: (change: RoomChange) => void, onConnection: (connected: boolean) => void) {
    const events = new EventSource(endpoint('events', roomId))
    events.onmessage = ({ data }) => {
      if (data === 'ready') onConnection(true)
      else if (data === 'messages' || data === 'browser' || data === 'membership' || data === 'room-deleted') onChange(data)
    }
    events.onerror = () => onConnection(false)
    return () => events.close()
  },
}
