import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog'
import { Input } from '@ui-sdk/react/input'
import { AddIcon, AltArrowLeftIcon, AltArrowRightIcon, ClapperboardIcon, LinkIcon } from '@solar-icons/react/linear'
import { CopyCodeButton } from '../../shared/ui/copy-code-button'
import { SearchField } from '../../shared/ui/search-field'
import { cinemaSearchKey, formatCount } from '../cinema/cinema-data'
import { liveApi, type LiveRoom } from './live-api'
import { ConversationAvatar } from './chat/conversation-avatar'
import { AddRoomFriends } from './add-room-friends'
import type { ScreeningAction } from './screening-intent'
import './rooms-app.css'

type RoomsDialog = { mode: 'create' | 'join' } | { mode: 'room'; room: LiveRoom; cover?: string }
type People = Awaited<ReturnType<typeof liveApi.roomMembers>>
const covers = ['harbor', 'hillside', 'rain-garden']

function roomCover(id: string) {
  const index = Array.from(id).reduce((total, letter) => total + letter.charCodeAt(0), 0) % covers.length
  return covers[index]
}

function RoomDetails({ room, cover, onChat, onScreening, onBack, onMembersChanged }: {
  room: LiveRoom
  cover?: string
  onChat: () => void
  onScreening: (action: ScreeningAction) => void
  onBack: () => void
  onMembersChanged: () => void
}) {
  const [live, setLive] = useState(room.screeningViewers !== undefined)
  const [people, setPeople] = useState<People>()
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [adding, setAdding] = useState(false)
  useEffect(() => {
    const request = new AbortController()
    liveApi.activeCall(room.id, request.signal).then(callId => {
      if (!request.signal.aborted) setLive(Boolean(callId))
    }).catch(() => {})
    return () => request.abort()
  }, [room.id])
  useEffect(() => {
    const request = new AbortController()
    liveApi.roomMembers(room.id, request.signal).then(members => {
      if (!request.signal.aborted) { setPeople(members); setError(false) }
    }).catch(() => {
      if (!request.signal.aborted) setError(true)
    })
    return () => request.abort()
  }, [room.id, retry])
  const members = people ?? []
  return <section className="rooms-app-detail" aria-label={room.name}>
    <div className="rooms-app-toolbar shiba-toolbar"><Button className="shiba-button" onClick={onBack}>
      <AltArrowLeftIcon size={15} aria-hidden="true" />All rooms
    </Button></div>
    <header className="rooms-app-banner rooms-app-art" data-cover={cover ?? roomCover(room.id)}>
      <h2>{room.name}</h2>{room.description && <p>{room.description}</p>}
    </header>
    <div className="rooms-app-details">
      <div className="rooms-app-actions">
        <Button className="shiba-button" onClick={onChat}>Open chat</Button>
        {(live || room.role === 'master') && <Button className="shiba-button" data-variant="primary" onClick={() => onScreening(live ? 'join' : 'start')}>
          <ClapperboardIcon size={15} aria-hidden="true" />{live ? 'Join screening' : 'Start screening'}
        </Button>}
      </div>
      <div>
        <div className="rooms-app-members-heading"><h3>Members</h3>
          {room.role !== 'member' && <Button className="shiba-button" aria-expanded={adding} onClick={() => setAdding(!adding)}>
            {adding ? 'Hide friends' : 'Add friends'}
          </Button>}
        </div>
        {error ? <><p>Couldn’t load members.</p><Button className="shiba-button" onClick={() => { setError(false); setRetry(retry + 1) }}>Retry</Button></>
          : !people ? <p role="status">Loading members…</p>
            : <ul className="rooms-app-people">{members.map(person => <li key={person.id}>
              <ConversationAvatar name={person.name} portrait={person.portrait} /><span dir="auto">{person.name}</span>
            </li>)}</ul>}
        {adding && <AddRoomFriends roomId={room.id} members={new Set(members.map(person => person.id))}
          onAdded={() => { setRetry(current => current + 1); onMembersChanged() }} />}
      </div>
      <div className="rooms-app-invite">
        <label>Invite code<Input value={room.inviteCode} readOnly /></label>
        <CopyCodeButton value={room.inviteCode} />
      </div>
    </div>
  </section>
}

export function LiveRooms({ onOpen, onScreening }: {
  onOpen: (room: LiveRoom) => void
  onScreening: (id: string, action: ScreeningAction) => void
}) {
  const [rooms, setRooms] = useState<LiveRoom[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<RoomsDialog>()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    liveApi.listRooms(request.signal).then(setRooms).catch(() => {
      if (!request.signal.aborted) setFailed(true)
    })
    return () => request.abort()
  }, [attempt])

  function open(next: RoomsDialog) {
    setValue('')
    setError('')
    setDialog(next)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dialog || dialog.mode === 'room' || busy || !value.trim()) return
    setBusy(true)
    setError('')
    try {
      const room = await (dialog.mode === 'join' ? liveApi.joinRoom(value.trim()) : liveApi.createRoom(value.trim()))
      setRooms(current => [room, ...(current ?? []).filter(entry => entry.id !== room.id)])
      setQuery('')
      open({ mode: 'room', room })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Couldn’t open the room.')
    } finally { setBusy(false) }
  }

  const search = cinemaSearchKey(query)
  const shown = (rooms ?? []).filter(room => cinemaSearchKey(room.name).includes(search))
  const featured = !search && (shown.find(room => room.screeningViewers !== undefined) ?? shown[0])
  const ordered = featured ? [featured, ...shown.filter(room => room.id !== featured.id)] : shown
  if (dialog && dialog.mode === 'room') {
    const room = dialog.room
    return <RoomDetails key={room.id} room={room} cover={dialog.cover} onBack={() => setDialog(undefined)}
      onMembersChanged={() => setAttempt(current => current + 1)}
      onChat={() => onOpen(room)} onScreening={action => onScreening(room.id, action)} />
  }
  return <section className="rooms-app" aria-label="Rooms directory">
    <header className="rooms-app-toolbar shiba-toolbar">
      <SearchField aria-label="Find a room" placeholder="Find a room" value={query} onValueChange={setQuery} />
      <div className="rooms-app-actions">
        <Button className="shiba-button" onClick={() => open({ mode: 'join' })}><LinkIcon size={15} aria-hidden="true" />Join by invite</Button>
        <Button className="shiba-button" data-variant="primary" onClick={() => open({ mode: 'create' })}><AddIcon size={15} aria-hidden="true" />New room</Button>
      </div>
    </header>
    <div className="rooms-app-grid">
      {ordered.map(room => <Button key={room.id} className="rooms-app-card" data-featured={room === featured || undefined}
        aria-label={'Open ' + room.name} onClick={() => open({ mode: 'room', room, cover: room === featured ? covers[0] : undefined })}>
        <span className="rooms-app-art" data-cover={room === featured ? covers[0] : roomCover(room.id)} />
        <span className="rooms-app-card-label"><span>{room.name}</span>
          <small>{room.screeningViewers !== undefined ? formatCount(room.screeningViewers, 'watching')
            : room.memberCount !== undefined ? formatCount(room.memberCount, 'member', 'members') : room.role === 'master' ? 'You manage this room' : 'Room member'}</small>
        </span>
        <AltArrowRightIcon size={15} aria-hidden="true" />
      </Button>)}
      {!ordered.length && <div className="rooms-app-empty">
        {failed ? <><p role="alert">Couldn’t load rooms.</p><Button className="shiba-button" onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>Retry</Button></>
          : <p role="status">{!rooms ? 'Loading your rooms…' : search ? 'No matching rooms.' : 'Create or join a room to get started.'}</p>}
      </div>}
    </div>
    <Dialog open={Boolean(dialog)} onOpenChange={open => { if (!open && !busy) setDialog(undefined) }}>
      <DialogContent className="cinema-dialog rooms-app-dialog">
        {dialog && <>
          <DialogTitle>{dialog.mode === 'create' ? 'Create a room' : 'Join by invite'}</DialogTitle>
          <DialogDescription>{dialog.mode === 'create' ? 'Give your group a name.' : 'Enter the invite code you received.'}</DialogDescription>
          <form onSubmit={submit}>
            <label>{dialog.mode === 'create' ? 'Room name' : 'Invite code'}
              <Input value={value} onValueChange={setValue} maxLength={dialog.mode === 'create' ? 100 : 64} required />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="cinema-dialog-actions">
              <DialogClose className="shiba-button" disabled={busy}>Cancel</DialogClose>
              <Button className="shiba-button" data-variant="primary" type="submit" disabled={busy || !value.trim()}>
                {busy ? 'Opening…' : dialog.mode === 'create' ? 'Create room' : 'Join room'}
              </Button>
            </div>
          </form>
        </>}
      </DialogContent>
    </Dialog>
  </section>
}
