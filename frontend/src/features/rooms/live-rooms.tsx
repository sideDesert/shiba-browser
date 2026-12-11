import { ActionGroup, Toolbar } from '../../components/ui/toolbar'
import { Feedback } from '../../components/ui/feedback'
import { ScreeningButton } from './screening-button'
import { RoomCard, RoomCardsSkeleton, RoomDirectoryToolbar } from './room-directory'
import { Dialog } from '../../components/ui/dialog'
import { RoomEntryForm } from './room-dialogs'
import { useScreeningPresence } from './use-screening-presence'
import { RoomInviteQR } from './room-invite-qr'
import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/button'
import { AltArrowLeftIcon } from '@solar-icons/react/linear'
import { InviteCodeField } from '../../components/ui/invite-code-field'
import { PersonRowsSkeleton } from '../../components/ui/person-rows-skeleton'
import { MemberList } from '../../components/ui/person-row'
import { cinemaSearchKey, formatCount } from '../cinema/cinema-data'
import { liveApi, type LiveRoom } from './live-api'
import { Avatar } from '../../components/ui/avatar'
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

function RoomDetails({ room, cover, onChat, onScreening, onBack, onMembersChanged, onSettings }: {
  room: LiveRoom
  cover?: string
  onChat: () => void
  onScreening: (action: ScreeningAction) => void
  onBack: () => void
  onSettings: () => void
  onMembersChanged: () => void
}) {
  const live = useScreeningPresence(room)
  const [people, setPeople] = useState<People>()
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [picker, setPicker] = useState<'add' | 'invite'>()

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
    <Toolbar className="rooms-app-toolbar"><Button onClick={onBack}>
      <AltArrowLeftIcon size={15} aria-hidden="true" />All rooms
    </Button></Toolbar>
    <header className="rooms-app-banner rooms-app-art" data-cover={cover ?? roomCover(room.id)}>
      {room.portrait && <span className="justify-self-center"><Avatar name={room.name} src={room.portrait} colorKey={room.id} group /></span>}
      <h2>{room.name}</h2>{room.description && <p>{room.description}</p>}
    </header>
    <div className="rooms-app-details">
      <ActionGroup>
        <Button onClick={onChat}>Open chat</Button>
        {(live || (live === false && room.role !== 'member')) && <ScreeningButton live={Boolean(live)} variant="primary" onClick={() => onScreening(live ? 'join' : 'start')} />}
      </ActionGroup>
      <div>
        <div className="rooms-app-members-heading"><h3>Members</h3>
          <ActionGroup>
            <Button aria-expanded={picker === 'invite'} onClick={() => setPicker(picker === 'invite' ? undefined : 'invite')}>Invite a friend</Button>
            {room.role !== 'member' && <Button aria-expanded={picker === 'add'} onClick={() => setPicker(picker === 'add' ? undefined : 'add')}>Add friends</Button>}
          </ActionGroup>
        </div>
        {error && <Feedback tone="error" onRetry={() => { setError(false); setRetry(retry + 1) }}>Couldn’t load members.</Feedback>}
        {people ? <MemberList members={members} /> : !error && <PersonRowsSkeleton label="Loading members…" wrap />}
        {picker && people && <AddRoomFriends key={picker} inviteCode={picker === 'invite' ? room.inviteCode : undefined} roomId={room.id} members={new Set(members.map(person => person.id))}
          onAdded={() => { setRetry(current => current + 1); onMembersChanged() }} />}
      </div>
      <Button onClick={onSettings}>Group settings</Button>
      <RoomInviteQR code={room.inviteCode} />
      <InviteCodeField code={room.inviteCode} />
    </div>
  </section>
}

export function LiveRooms({ onOpen, onScreening, updatedRoom }: {
  updatedRoom?: LiveRoom
  onOpen: (room: LiveRoom, settings?: boolean) => void
  onScreening: (id: string, action: ScreeningAction) => void
}) {
  const [rooms, setRooms] = useState<LiveRoom[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<RoomsDialog>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    let pending = false
    async function refresh() {
      if (pending || document.hidden) return
      pending = true
      try {
        const result = await liveApi.listRooms(request.signal)
        if (!request.signal.aborted) { setRooms(result); setFailed(false) }
      } catch {
        if (!request.signal.aborted) setFailed(true)
      } finally { pending = false }
    }
    void refresh()
    const timer = window.setInterval(refresh, 12000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      request.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [attempt])

  function open(next: RoomsDialog) {
    setError('')
    setDialog(next)
  }

  async function submit(value: string) {
    if (!dialog || dialog.mode === 'room' || busy) return
    setBusy(true)
    setError('')
    try {
      const room = await (dialog.mode === 'join' ? liveApi.joinRoom(value) : liveApi.createRoom(value))
      setRooms(current => [room, ...(current ?? []).filter(entry => entry.id !== room.id)])
      setQuery('')
      open({ mode: 'room', room })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Couldn’t open the room.')
    } finally { setBusy(false) }
  }

  useEffect(() => {
    if (!updatedRoom) return
    setDialog(current => current && current.mode === 'room' && current.room.id === updatedRoom.id ? { ...current, room: updatedRoom } : current)
    setRooms(current => current && current.map(room => room.id === updatedRoom.id ? updatedRoom : room))
  }, [updatedRoom])

  const search = cinemaSearchKey(query)
  const shown = (rooms ?? []).filter(room => cinemaSearchKey(room.name).includes(search))
  const featured = !search && (shown.find(room => room.screeningViewers !== undefined) ?? shown[0])
  const ordered = featured ? [featured, ...shown.filter(room => room.id !== featured.id)] : shown
  if (dialog && dialog.mode === 'room') {
    const room = dialog.room
    return <RoomDetails key={room.id} room={room} cover={dialog.cover} onBack={() => setDialog(undefined)}
      onSettings={() => onOpen(room, true)}
      onMembersChanged={() => setAttempt(current => current + 1)}
      onChat={() => onOpen(room)} onScreening={action => onScreening(room.id, action)} />
  }
  return <section className="rooms-app" aria-label="Rooms directory">
    <RoomDirectoryToolbar query={query} onSearch={setQuery} onJoin={() => open({ mode: 'join' })} onCreate={() => open({ mode: 'create' })} />
    <div className="rooms-app-grid">
      {ordered.map(room => <RoomCard key={room.id} name={room.name} portrait={room.portrait} featured={room === featured}
        cover={room === featured ? covers[0] : roomCover(room.id)}
        description={room.presenceUnavailable ? 'Screening status unavailable' : room.screeningViewers !== undefined ? formatCount(room.screeningViewers, 'watching')
          : room.memberCount !== undefined ? formatCount(room.memberCount, 'member', 'members') : room.role === 'master' ? 'You manage this room' : 'Room member'}
        onOpen={() => open({ mode: 'room', room, cover: room === featured ? covers[0] : undefined })} />)}
      {!rooms && !failed && <RoomCardsSkeleton featured={!search} />}
      {failed && <div className="col-span-full p-2"><Feedback tone="error" onRetry={() => { setFailed(false); setAttempt(attempt + 1) }}>
        {rooms ? 'Room activity may be out of date.' : 'Couldn’t load rooms.'}
      </Feedback></div>}
      {rooms && !ordered.length && !failed && <div className="rooms-app-empty">
        <Feedback>{search ? 'No matching rooms.' : 'Create or join a room to get started.'}</Feedback>
      </div>}
    </div>
    <Dialog open={Boolean(dialog)} dismissible={!busy} onOpenChange={open => { if (!open && !busy) setDialog(undefined) }}>
      {dialog && <RoomEntryForm key={dialog.mode} mode={dialog.mode} busy={busy} error={error} onSubmit={submit}
        maxLength={dialog.mode === 'create' ? 100 : 64}
        description={dialog.mode === 'create' ? 'Give your group a name.' : 'Enter the invite code you received.'} />}
    </Dialog>
  </section>
}
