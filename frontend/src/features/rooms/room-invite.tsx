import { roomInvite } from './room-queries'
import { useState } from 'react'
import { SheetActions, SheetConfirm, SheetSection, DangerAction } from '../../application/lounge/aqua/sheets'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { Feedback } from '../../components/ui/feedback'
import { Key } from '../../components/ui/aqua-key'
import { InviteCodeField } from '../../components/ui/invite-code-field'
import { AddRoomFriends } from './add-room-friends'
import { RoomInviteQR } from './room-invite-qr'
import { liveApi, type LiveRoom } from './live-api'

export function InviteFriendsPanel({ room, members }: { room: LiveRoom; members?: { id: string }[] }) {
  const roomId = room.id
  const invite = roomInvite(roomId)
  const client = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const reset = useMutation({
    mutationFn: () => liveApi.regenerateInvite(roomId),
    onSuccess: async code => {
      const { queryKey } = invite
      await client.cancelQueries({ queryKey })
      client.setQueryData(queryKey, code)
      setConfirm(false)
    },
  })
  const { data: code, isError: failed, refetch } = useQuery(invite)
  if (failed) return <>
    <Feedback tone="error">Couldn’t load the invite.</Feedback>
    <SheetActions><Key onClick={() => void refetch()}>Retry</Key></SheetActions>
  </>
  if (!code) return <Feedback>Loading invite…</Feedback>
  return <>
    {members && <SheetSection title="Send an invitation">
      <AddRoomFriends key={code} roomId={roomId} roomName={room.name} inviteCode={code} members={members} />
    </SheetSection>}
    <SheetSection title="Share room access">
      <InviteCodeField code={code} />
      <div className="justify-self-center"><RoomInviteQR code={code} /></div>
      {room.role === 'admin' && (confirm ? <SheetConfirm label="Confirm new link" busy={reset.isPending}
        cancel={() => { reset.reset(); setConfirm(false) }} confirm={() => reset.mutate()}>
        The current link and QR code will stop working.
      </SheetConfirm> : <SheetActions><DangerAction onClick={() => setConfirm(true)}>Replace invite link</DangerAction></SheetActions>)}
      {reset.error && <p role="alert">{reset.error.message}</p>}
    </SheetSection>
  </>
}
