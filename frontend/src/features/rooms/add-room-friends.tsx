import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@ui-sdk/react/button'
import { friendsApi } from '../friends/friends-api'
import type { Person } from '../friends/friends-schema'
import { ConversationAvatar } from './chat/conversation-avatar'
import { liveApi } from './live-api'

export function AddRoomFriends({ roomId, members, onAdded }: {
  roomId: string; members: Set<string>; onAdded: () => void
}) {
  const [friends, setFriends] = useState<Person[]>()
  const [selected, setSelected] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    friendsApi.list(request.signal).then(result => setFriends(result.friends)).catch(() => {
      if (!request.signal.aborted) setFailed(true)
    })
    return () => request.abort()
  }, [])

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
  return <form className="rooms-app-add" onSubmit={submit}>
    {failed ? <p role="alert">Couldn’t load friends.</p> : !available ? <p role="status">Loading friends…</p> : available.length > 0 ? <>
      <fieldset disabled={busy} aria-label="Friends to add">
        {available.map(friend => <label key={friend.id}>
          <input type="checkbox" checked={selected.includes(friend.id)} disabled={selected.length >= 50 && !selected.includes(friend.id)}
            onChange={event => setSelected(event.currentTarget.checked ? [...selected, friend.id] : selected.filter(id => id !== friend.id))} />
          <ConversationAvatar name={friend.name} portrait={friend.portrait} />{friend.name}
        </label>)}
      </fieldset>
      <Button className="cinema-button" type="submit" disabled={!selected.length || busy}>{busy ? 'Adding…' : 'Add selected'}</Button>
    </> : <p>No friends available to add.</p>}
    {status && <p role="status">{status}</p>}
  </form>
}
