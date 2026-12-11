import { PersonRowsSkeleton } from '../../components/ui/person-rows-skeleton'
import { Feedback } from '../../components/ui/feedback'
import { useEffect, useState, type FormEvent } from 'react'
import { SearchField } from '../../components/ui/search-field'
import { Button } from '../../components/ui/button'
import { friendsApi } from '../friends/friends-api'
import type { Person } from '../friends/friends-schema'
import { Checkbox } from '../../components/ui/checkbox'
import { PersonIdentity, PersonRow } from '../../components/ui/person-row'
import { roomInviteUrl } from './room-invite-url'
import { liveApi } from './live-api'

export function AddRoomFriends({ roomId, members, inviteCode, onAdded }: {
  roomId: string; inviteCode?: string; members: Set<string>; onAdded: () => void
}) {
  const [friends, setFriends] = useState<Person[]>()
  const [selected, setSelected] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [invited, setInvited] = useState<string[]>([])

  useEffect(() => {
    const request = new AbortController()
    friendsApi.list(request.signal).then(result => {
      if (!request.signal.aborted) setFriends(result.friends)
    }).catch(() => {
      if (!request.signal.aborted) setFailed(true)
    })
    return () => request.abort()
  }, [attempt])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected.length || busy) return
    setBusy(true)
    setStatus('')
    try {
      const { added } = await liveApi.addFriends(roomId, selected)
      setStatus(added === selected.length ? `Added ${added} ${added === 1 ? 'friend' : 'friends'}.` : `Added ${added} of ${selected.length} selected friends.`)
      setSelected([])
      onAdded()
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Couldn’t add friends. Try again.')
    } finally { setBusy(false) }
  }

  const available = friends && friends.filter(friend => !members.has(friend.id))
  const matches = (available ?? []).filter(friend => friend.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  async function invite(friend: Person) {
    if (!inviteCode || busy) return
    setBusy(true)
    setSending(friend.id)
    setStatus('')
    try {
      await liveApi.directSend(friend.id, roomInviteUrl(inviteCode))
      setInvited(current => [...current, friend.id])
      setStatus('Invitation sent to ' + friend.name + '.')
    } catch (issue) { setStatus(issue instanceof Error ? issue.message : 'Couldn’t send invitation.') }
    finally { setBusy(false); setSending('') }
  }
  return <form className="rooms-app-add" onSubmit={submit}>
    <SearchField aria-label="Search friends" value={query} onValueChange={setQuery} className="w-full" />
    {failed ? <Feedback tone="error" onRetry={() => { setFailed(false); setAttempt(value => value + 1) }}>Couldn’t load friends.</Feedback>
      : !available ? <PersonRowsSkeleton label="Loading friends…" className="w-full" /> : available.length > 0 ? <>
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
    </> : <p>No friends available to add.</p>}
    {status && <Feedback>{status}</Feedback>}
  </form>
}
