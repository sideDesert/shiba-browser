import { useQuery } from '@tanstack/react-query'
import { type ReactNode } from 'react'
import { Feedback } from '../../components/ui/feedback'
import { InviteCodeField } from '../../components/ui/invite-code-field'
import { AddRoomFriends } from './add-room-friends'
import { RoomInviteQR } from './room-invite-qr'
import { liveApi, type LiveRoom } from './live-api'

export function RoomInvite({ roomId, children }: { roomId: string; children: (code: string) => ReactNode }) {
  const { data: code, isError: failed, refetch } = useQuery({
    queryKey: ['room', roomId, 'invite'], queryFn: ({ signal }) => liveApi.getInviteCode(roomId, signal),
  })
  if (failed) return <Feedback tone="error" onRetry={() => { void refetch() }}>Couldn’t load the invite.</Feedback>
  return code ? children(code) : <Feedback>Loading invite…</Feedback>
}

export function InviteFriendsPanel({ room, members, status }: {
  room: LiveRoom; members?: { id: string }[]; status?: ReactNode
}) {
  return <RoomInvite key={room.id} roomId={room.id}>{code => <div className="room-invite-panel">
    {status ?? (members && <AddRoomFriends roomId={room.id} roomName={room.name} inviteCode={code}
      members={new Set(members.map(person => person.id))} />)}
    <InviteCodeField code={code} />
    <RoomInviteQR code={code} />
  </div>}</RoomInvite>
}
