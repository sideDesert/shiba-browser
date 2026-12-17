import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { PersonRowsSkeleton } from '../../components/ui/person-rows-skeleton'
import { Feedback } from '../../components/ui/feedback'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from '../../components/ui/toast'
import { SearchField } from '../../components/ui/search-field'
import { Button } from '../../components/ui/button'
import { contactsQuery } from '../friends/use-friends'
import type { Person } from '../friends/friends-schema'
import { Checkbox } from '../../components/ui/checkbox'
import { PersonIdentity, PersonRow } from '../../components/ui/person-row'
import { roomInviteUrl } from './room-invite-url'
import { liveApi } from './live-api'

export function AddRoomFriends({ roomId, roomName, members, inviteCode, onAdded, onEmpty }: {
  roomId: string; roomName: string; inviteCode?: string; members: Set<string>; onAdded?: () => void; onEmpty?: () => void
}) {
  const client = useQueryClient()
  const { data: contacts, isError: failed, refetch, isFetching } = useQuery(contactsQuery)
  const friends = contacts && contacts.friends
  const add = useMutation({
    mutationFn: (ids: string[]) => liveApi.addFriends(roomId, ids),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['room', roomId, 'members'] }) },
  })
  const inviteFriend = useMutation({
    mutationFn: ({ id, code }: { id: string; code: string }) => liveApi.directSend(id, roomInviteUrl(code)),
    onSuccess: (_, { id }) => { void client.invalidateQueries({ queryKey: ['direct', id, 'history'] }) },
  })
  const [selected, setSelected] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState('')
  const [query, setQuery] = useState('')
  const [invited, setInvited] = useState<string[]>([])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected.length || busy) return
    setBusy(true)
    setStatus('')
    try {
      const { added } = await add.mutateAsync(selected)
      setStatus(added === selected.length ? `Added ${added} ${added === 1 ? 'friend' : 'friends'}.` : `Added ${added} of ${selected.length} selected friends.`)
      setSelected([])
      if (onAdded) onAdded()
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Couldn’t add friends. Try again.')
    } finally { setBusy(false) }
  }

  const available = friends && friends.filter(friend => !members.has(friend.id))
  const empty = Boolean(!isFetching && available && available.length === 0 && !status)
  useEffect(() => {
    if (!empty) return
    toast.info('No friends available to add.', { id: 'no-available-friends' })
    if (onEmpty) onEmpty()
  }, [empty, onEmpty])

  const matches = (available ?? []).filter(friend => friend.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  async function invite(friend: Person) {
    if (!inviteCode || busy) return
    setBusy(true)
    setSending(friend.id)
    setStatus('')
    try {
      await inviteFriend.mutateAsync({ id: friend.id, code: inviteCode })
      setInvited(current => [...current, friend.id])
      toast.success('Invitation sent', { description: friend.name + ' · ' + roomName })
    } catch (issue) { setStatus(issue instanceof Error ? issue.message : 'Couldn’t send invitation.') }
    finally { setBusy(false); setSending('') }
  }
  if (empty) return null
  const inviteRows = inviteCode && available ? Math.min(3, available.length) : undefined
  return <form className="rooms-app-add" data-invite-rows={inviteRows} onSubmit={submit}>
    <SearchField aria-label="Search friends" value={query} onValueChange={setQuery} className="w-full" />
    {failed ? <Feedback tone="error" onRetry={() => { void refetch() }}>Couldn’t load friends.</Feedback>
      : !available ? <PersonRowsSkeleton label="Loading friends…" className="w-full" /> : available.length > 0 && <>
      {!matches.length && <p>No matching friends.</p>}
      {inviteCode ? <ul>{matches.map(friend => <PersonRow person={friend} divided={false} key={friend.id}>
        <Button type="button" disabled={busy || invited.includes(friend.id)} onClick={() => void invite(friend)}>
          {sending === friend.id ? 'Sending…' : invited.includes(friend.id) ? 'Sent' : 'Send invite'}
        </Button>
      </PersonRow>)}</ul> : <><fieldset disabled={busy} aria-label="Friends to add">
        {matches.map(friend => <Checkbox key={friend.id} checked={selected.includes(friend.id)} disabled={busy || (selected.length >= 50 && !selected.includes(friend.id))}
            onCheckedChange={checked => setSelected(checked === true ? [...selected, friend.id] : selected.filter(id => id !== friend.id))}>
          <PersonIdentity person={friend} />
        </Checkbox>)}
      </fieldset>
      <Button type="submit" disabled={!selected.length || busy}>{busy ? 'Adding…' : 'Add selected'}</Button></>}
    </>}
    {status && <Feedback tone={inviteCode ? 'error' : undefined}>{status}</Feedback>}
  </form>
}
