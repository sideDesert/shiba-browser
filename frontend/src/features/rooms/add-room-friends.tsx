import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { PersonRowsSkeleton } from '../../components/ui/person-rows-skeleton'
import { Feedback } from '../../components/ui/feedback'
import { useState, type FormEvent } from 'react'
import { toast } from '../../components/ui/toast'
import { SheetActions, SheetEmpty, SheetSearch } from '../../application/lounge/aqua/sheets'
import { Key } from '../../application/lounge/aqua/parts'
import { Icon } from '../../application/lounge/aqua/icons'
import { useIdentity } from '../lounge/identity'
import { contactsQuery } from '../friends/use-friends'
import type { Person } from '../friends/friends-schema'
import { Checkbox } from '../../components/ui/checkbox'
import { roomInviteUrl } from './room-invite-url'
import { directHistoryKey, roomList, roomMembers } from './room-queries'
import { liveApi } from './live-api'

function addedMessage(added: number, selected: number) {
  return added === selected ? `Added ${added} ${added === 1 ? 'friend' : 'friends'}.` : `Added ${added} of ${selected} selected friends.`
}

export function AddRoomFriends({ roomId, roomName, members, inviteCode }: {
  roomId: string; roomName: string; inviteCode?: string; members: { id: string }[]
}) {
  const client = useQueryClient()
  const { data: contacts, isError: failed, refetch, isFetching } = useQuery(contactsQuery)
  const [selected, setSelected] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [invited, setInvited] = useState(() => new Set<string>())
  const add = useMutation({
    mutationFn: (ids: string[]) => liveApi.addFriends(roomId, ids),
    onSuccess: () => {
      setSelected([])
      void client.invalidateQueries({ queryKey: roomMembers(roomId).queryKey })
      void client.invalidateQueries({ queryKey: roomList.queryKey })
    },
  })
  const invite = useMutation({
    mutationFn: ({ friend, code }: { friend: Person; code: string }) => liveApi.directSend(friend.id, roomInviteUrl(code)),
    onSuccess: (_, { friend }) => {
      void client.invalidateQueries({ queryKey: directHistoryKey(friend.id) })
      setInvited(current => new Set(current).add(friend.id))
      toast.success('Invitation sent', { description: friend.name + ' · ' + roomName })
    },
  })
  const busy = invite.isPending || add.isPending
  const sending = invite.isPending ? invite.variables.friend.id : undefined
  const error = invite.error ?? add.error
  const status = error ? error.message : (add.isSuccess
    ? addedMessage(add.data.added, add.variables.length) : '')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!inviteCode && selected.length && !busy) add.mutate(selected)
  }

  const memberIds = new Set(members.map(member => member.id))
  const available = contacts && contacts.friends.filter(friend => !memberIds.has(friend.id))
  const empty = Boolean(!isFetching && available && available.length === 0 && !status)
  const term = query.trim().toLocaleLowerCase()
  const matches = term && available ? available.filter(friend => friend.name.toLocaleLowerCase().includes(term)) : available ?? []
  const { icon } = useIdentity(matches.map(friend => friend.id))
  if (failed) return <>
    <Feedback tone="error">Couldn’t load friends.</Feedback>
    <SheetActions><Key onClick={() => void refetch()}>Retry</Key></SheetActions>
  </>
  if (!available) return <PersonRowsSkeleton label="Loading friends…" className="w-full" />
  if (empty) return <SheetEmpty icon="friends">{inviteCode ? 'No friends available to invite.' : 'No friends available to add.'}</SheetEmpty>
  return <form onSubmit={submit} className="grid min-w-0 gap-(--space-em-75)">
    {available.length > 0 && <>
      <SheetSearch label="Search friends" value={query} change={setQuery} />
      {!matches.length && <p>No matching friends.</p>}
      {inviteCode ? matches.map(friend => <div key={friend.id} className="flex items-center gap-2">
        <Icon name={icon(friend.id)} /><span className="min-w-0 flex-1 truncate">{friend.name}</span>
        <Key disabled={busy || invited.has(friend.id)} onClick={() => invite.mutate({ friend, code: inviteCode })}>
          {sending === friend.id ? 'Sending…' : invited.has(friend.id) ? 'Sent' : 'Send invite'}
        </Key>
      </div>) : <>
        <fieldset className="grid min-w-0" disabled={busy} aria-label="Friends to add">
          {matches.map(friend => <Checkbox size="row" key={friend.id} checked={selected.includes(friend.id)}
            disabled={busy || (selected.length >= 50 && !selected.includes(friend.id))}
            onCheckedChange={checked => setSelected(checked === true ? [...selected, friend.id] : selected.filter(id => id !== friend.id))}>
            <Icon name={icon(friend.id)} />{friend.name}
          </Checkbox>)}
        </fieldset>
        <SheetActions><Key primary type="submit" disabled={!selected.length || busy}>{busy ? 'Adding…' : 'Add selected'}</Key></SheetActions>
      </>}
    </>}
    {status && <Feedback tone={error ? 'error' : undefined}>{status}</Feedback>}
  </form>
}
