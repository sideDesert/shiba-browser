import { queryOptions, type QueryClient } from '@tanstack/react-query'
import { uploadPicture } from '../images/upload-picture'
import type { GroupMember, LiveRoom } from './room-contracts'
import { liveApi } from './live-api'

export const roomList = queryOptions({
  queryKey: ['rooms'], gcTime: Infinity, refetchInterval: 12000,
  queryFn: ({ signal }) => liveApi.listRooms(signal),
})

function roomQuery<T>(key: string, get: (id: string, signal: AbortSignal) => Promise<T>) {
  return (id: string) => queryOptions({
    queryKey: ['room', id, key],
    queryFn: ({ signal }) => get(id, signal),
  })
}

export const roomMembers = roomQuery('members', (id, signal) => liveApi.roomMembers(id, signal))
export const activeCall = roomQuery('call', (id, signal) => liveApi.activeCall(id, signal))
export const moderation = roomQuery('moderation', (id, signal) => liveApi.moderation(id, signal))
export const roomInvite = roomQuery('invite', (id, signal) => liveApi.getInviteCode(id, signal))
export const directHistoryKey = (id: string) => ['direct', id, 'history'] as const

export type Removal = 'delete' | 'leave' | 'ban' | 'remove'
export type RoomChange = Removal | 'promote' | 'demote' | { name: string } | { file: File }

export async function changeRoom(client: QueryClient, id: string, action: RoomChange, member?: GroupMember) {
  const patch = (changes: Partial<LiveRoom>) => client.setQueryData(roomList.queryKey, rooms =>
    rooms && rooms.map(room => room.id === id ? { ...room, ...changes } : room))

  if (typeof action === 'object') {
    const changes = 'name' in action ? action : { portrait: await uploadPicture(action.file) }
    await liveApi.updateRoom(id, changes)
    patch(changes)
    return 'name' in action ? 'Room name saved.' : 'Room photo updated.'
  }
  if (action === 'leave' || action === 'delete') return liveApi.exitRoom(id, action)
  if (!member) throw new Error('This member is no longer available.')
  await liveApi.changeMember(id, member.id, action)
  const { queryKey } = roomMembers(id)
  await client.cancelQueries({ queryKey })
  if (action === 'ban' || action === 'remove') {
    const next = client.setQueryData(queryKey, rows => rows && rows.filter(row => row.id !== member.id))
    if (next) patch({ memberCount: next.length })
    return action === 'ban' ? 'Member banned.' : 'Member removed.'
  }
  const role = action === 'promote' ? 'admin' : 'member'
  client.setQueryData(queryKey, rows => rows && rows.map(row => row.id === member.id ? { ...row, role } : row))
  return member.name + (role === 'admin' ? ' is now an admin.' : ' is now a member.')
}
