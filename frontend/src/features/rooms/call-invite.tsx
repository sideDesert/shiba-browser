import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Sheet, SheetEmpty, SheetSearch, SheetConfirm } from '../../application/lounge/aqua/sheets'
import { Key } from '../../components/ui/aqua-key'
import { isInvitePath, isRoomId } from '../../lib/identifiers'
import { contactsQuery } from '../friends/use-friends'
import { liveApi, type LiveRoom } from './live-api'
import { directHistoryKey, roomMembers } from './room-queries'
import { roomInviteUrl } from './room-invite-url'

export type CallInvite = { callId: string } & ({ roomId: string } | { code: string })

export function readCallInvite(url: URL): CallInvite | undefined {
  const callId = url.searchParams.get('call')
  if (!callId || !isRoomId(callId) || url.href !== url.origin + url.pathname + '?call=' + callId) return
  if (isInvitePath(url.pathname)) return { callId, code: url.pathname.slice('/join/'.length) }
  const roomId = url.pathname.slice('/rooms/'.length)
  if (url.pathname.startsWith('/rooms/') && isRoomId(roomId)) return { callId, roomId }
}

export function InviteToCall({ room, callId, participants, close }: {
  room: LiveRoom; callId: string; participants: { id: string }[]; close: () => void
}) {
  const client = useQueryClient()
  const friends = useQuery(contactsQuery)
  const members = useQuery(roomMembers(room.id))
  const [search, setSearch] = useState('')
  const [confirm, setConfirm] = useState<string>()
  const [sent, setSent] = useState<string[]>([])
  const send = useMutation({
    mutationFn: async ({ id, access }: { id: string; access: boolean }) => {
      if (access && room.role !== 'admin') throw new Error('Only admins can share room access.')
      const url = access ? roomInviteUrl(await liveApi.getInviteCode(room.id)) : location.origin + '/rooms/' + room.id
      if (await liveApi.activeCall(room.id) !== callId) throw new Error('This call has ended.')
      await liveApi.directSend(id, url + '?call=' + callId)
    },
    onSuccess: (_, { id }) => {
      setSent(ids => [...ids, id])
      setConfirm(undefined)
      void client.invalidateQueries({ queryKey: directHistoryKey(id) })
    },
  })
  const list = friends.data && friends.data.friends.filter(person => !participants.some(p => p.id === person.id))
  const matches = list && list.filter(person => person.name.toLowerCase().includes(search.trim().toLowerCase()))
  const roster = members.data
  return <Sheet title={'Invite to ' + room.name} close={close}>
    {friends.isError || members.isError ? <Key onClick={() => {
      void friends.refetch()
      void members.refetch()
    }}>Retry loading friends</Key> : !roster || !matches ? 'Loading friends…' :
      !list || !list.length ? <SheetEmpty icon="friends">No other friends to invite.</SheetEmpty> : <>
        <SheetSearch label="Search friends" value={search} change={value => { setSearch(value); setConfirm(undefined) }} />
        {!matches.length && <p>No matching friends.</p>}
        {matches.map(friend => {
          const id = friend.id
          const access = !roster.some(member => member.id === id)
          const invited = sent.includes(id)
          const invite = () => send.mutate({ id, access })
          if (confirm === id && access && room.role === 'admin') return <SheetConfirm key={id}
            label="Send invite" busy={send.isPending} cancel={() => setConfirm(undefined)} confirm={invite}>
            Send {friend.name} a reusable room link? Anyone with the link can join this room and read its history.
          </SheetConfirm>
          return <div key={id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 flex-1 wrap-anywhere">{friend.name}</span>
            {access && room.role !== 'admin' ? <span>Admin invite required</span> :
              <Key disabled={invited || send.isPending} aria-label={invited ? 'Sent to ' + friend.name : 'Invite ' + friend.name}
                onClick={access ? () => setConfirm(id) : invite}>
                {invited ? 'Sent' : send.isPending && send.variables.id === id ? 'Sending…' : access ? 'Room + call' : 'Invite'}
              </Key>}
          </div>
        })}
      </>}
    {send.error && <p role="alert">{send.error.message}</p>}
  </Sheet>
}
