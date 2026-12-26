import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Sheet, SheetEmpty, SheetSearch } from '../../application/lounge/aqua/sheets'
import { Key } from '../../components/ui/aqua-key'
import { isInvitePath, isRoomId } from '../../lib/identifiers'
import { contactsQuery } from '../friends/use-friends'
import { liveApi } from './live-api'

export type CallInvite = { callId: string } & ({ roomId: string } | { code: string })

export function readCallInvite(url: URL): CallInvite | undefined {
  const callId = url.searchParams.get('call')
  if (!callId || !isRoomId(callId) || url.href !== url.origin + url.pathname + '?call=' + callId) return
  if (isInvitePath(url.pathname)) return { callId, code: url.pathname.slice('/join/'.length) }
  const roomId = url.pathname.slice('/rooms/'.length)
  if (url.pathname.startsWith('/rooms/') && isRoomId(roomId)) return { callId, roomId }
}

export function InviteToCall({ sessionId, callId, participants, close }: {
  sessionId: string; callId: string; participants: { id: string }[]; close: () => void
}) {
  const friends = useQuery(contactsQuery)
  const [search, setSearch] = useState('')
  const [sent, setSent] = useState<string[]>([])
  const send = useMutation({
    mutationFn: (guest: string) => liveApi.changeDirect({ action: 'invite', id: sessionId, callId, guest }),
    onSuccess: (_, id) => setSent(ids => [...ids, id]),
  })
  const list = friends.data && friends.data.friends.filter(person => !participants.some(p => p.id === person.id))
  const matches = list && list.filter(person => person.name.toLowerCase().includes(search.trim().toLowerCase()))
  return <Sheet title="Invite to call" close={close}>
    {friends.isError ? <Key onClick={() => void friends.refetch()}>Retry loading friends</Key> :
      !list || !matches ? 'Loading friends…' :
      !list.length ? <SheetEmpty icon="friends">No other friends to invite.</SheetEmpty> : <>
        <SheetSearch label="Search friends" value={search} change={setSearch} />
        {!matches.length && <p>No matching friends.</p>}
        {matches.map(({ id, name }) => {
          const invited = sent.includes(id)
          return <div key={id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
            <Key disabled={invited || send.isPending} aria-label={invited ? 'Sent to ' + name : 'Invite ' + name}
              onClick={() => send.mutate(id)}>
              {invited ? 'Sent' : send.isPending && send.variables === id ? 'Sending…' : 'Invite'}
            </Key>
          </div>
        })}
      </>}
    {send.error && <p role="alert">{send.error.message}</p>}
  </Sheet>
}
