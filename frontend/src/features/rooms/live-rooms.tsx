import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { WindowContent, WindowHeader } from '../../components/ui/window'
import { roomList, roomMembers, useLiveRoomList } from './use-live-room-list'
import { ActionGroup, Toolbar } from '../../components/ui/toolbar'
import { Feedback } from '../../components/ui/feedback'
import { ScreeningButton } from './screening-button'
import { RoomCard, RoomCardsSkeleton, RoomDirectoryToolbar } from './room-directory'
import { Dialog } from '../../components/ui/dialog'
import { RoomEntryForm } from './room-dialogs'
import { useScreeningPresence } from './use-screening-presence'
import { InviteFriendsPanel } from './room-invite'
import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/button'
import { AltArrowLeftIcon } from '@solar-icons/react/linear'
import { PersonRowsSkeleton } from '../../components/ui/person-rows-skeleton'
import { MemberList } from '../../components/ui/person-row'
import { cinemaSearchKey, formatCount } from '../cinema/cinema-data'
import { liveApi, type LiveRoom } from './live-api'
import { Avatar } from '../../components/ui/avatar'
import { AddRoomFriends } from './add-room-friends'
import type { ScreeningAction } from './screening-intent'
import { featuredRoomCover, roomCover } from './room-cover'
import './rooms-app.css'

type RoomsDialog = { mode: 'create' | 'join' } | { mode: 'room'; room: LiveRoom; cover?: string }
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
  const { data: people, isError: error, refetch } = useQuery(roomMembers(room.id))
  const [picker, setPicker] = useState<'add' | 'invite'>()

  const members = people ?? []
  const canManage = room.role !== 'member'
  function inviteFriends() { setPicker(picker === 'invite' ? undefined : 'invite') }
  return <section className="rooms-app" aria-label={room.name}>
    <WindowHeader>
      <Toolbar className="rooms-app-toolbar"><Button onClick={onBack}>
        <AltArrowLeftIcon size={15} aria-hidden="true" />All rooms
      </Button></Toolbar>
    </WindowHeader>
    <WindowContent padded={false} className="rooms-app-detail">
      <header className="rooms-app-banner rooms-app-art" data-cover={cover ?? roomCover(room.id)}>
        {room.portrait && <span className="justify-self-center"><Avatar name={room.name} src={room.portrait} colorKey={room.id} group /></span>}
        <h2>{room.name}</h2>{room.description && <p>{room.description}</p>}
      </header>
      <div className="rooms-app-details">
        <ActionGroup>
          <Button onClick={onChat}>Open chat</Button>
          <ScreeningButton live={live} canStart={room.role !== 'member'} variant="primary" onClick={() => onScreening(live ? 'join' : 'start')} />
        </ActionGroup>
        <div>
          <div className="rooms-app-members-heading"><h3>Members</h3>
            {canManage && <ActionGroup>
              <Button aria-expanded={picker === 'invite'} onClick={inviteFriends}>Invite a friend</Button>
              <Button aria-expanded={picker === 'add'} onClick={() => setPicker(picker === 'add' ? undefined : 'add')}>Add friends</Button>
            </ActionGroup>}
          </div>
          {error && <Feedback tone="error" onRetry={() => { void refetch() }}>Couldn’t load members.</Feedback>}
          {people ? <MemberList members={members} /> : !error && <PersonRowsSkeleton label="Loading members…" wrap />}
          {canManage && picker === 'add' && people && <AddRoomFriends roomId={room.id} roomName={room.name} members={new Set(members.map(person => person.id))}
            onEmpty={() => setPicker(undefined)} onAdded={() => { onMembersChanged() }} />}
        </div>
        <Button onClick={onSettings}>Group settings</Button>
        {canManage && picker === 'invite' && <InviteFriendsPanel room={room} members={people} />}
      </div>
    </WindowContent>
  </section>
}

export function LiveRooms({ onOpen, onScreening, updatedRoom, removedRoom }: {
  updatedRoom?: LiveRoom
  removedRoom?: { id: string }
  onOpen: (room: LiveRoom, settings?: boolean) => void
  onScreening: (id: string, action: ScreeningAction) => void
}) {
  const { rooms, setRooms, failed, reload } = useLiveRoomList(true)
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<RoomsDialog>()
  const [error, setError] = useState('')
  const client = useQueryClient()
  const { mutateAsync, isPending: busy } = useMutation({
    mutationFn: ({ mode, value }: { mode: 'join' | 'create'; value: string }) =>
      mode === 'join' ? liveApi.joinRoom(value) : liveApi.createRoom(value),
    onSuccess: async room => {
      await client.cancelQueries({ queryKey: roomList.queryKey })
      setRooms(current => current && [room, ...current.filter(entry => entry.id !== room.id)])
      void client.invalidateQueries({ queryKey: roomList.queryKey })
    },
  })

  function open(next: RoomsDialog) {
    setError('')
    setDialog(next)
  }

  async function submit(value: string) {
    if (!dialog || dialog.mode === 'room' || busy) return
    setError('')
    try {
      const room = await mutateAsync({ mode: dialog.mode, value })
      setQuery('')
      open({ mode: 'room', room })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Couldn’t open the room.')
    }
  }

  useEffect(() => {
    if (!updatedRoom) return
    setDialog(current => current && current.mode === 'room' && current.room.id === updatedRoom.id ? { ...current, room: updatedRoom } : current)
  }, [updatedRoom])

  useEffect(() => {
    if (!removedRoom) return
    setDialog(current => current && current.mode === 'room' && current.room.id === removedRoom.id ? undefined : current)
  }, [removedRoom])

  const search = cinemaSearchKey(query)
  const shown = (rooms ?? []).filter(room => cinemaSearchKey(room.name).includes(search))
  const featured = !search && (shown.find(room => room.screeningViewers !== undefined) ?? shown[0])
  const ordered = featured ? [featured, ...shown.filter(room => room.id !== featured.id)] : shown
  if (dialog && dialog.mode === 'room') {
    const room = (rooms ?? []).find(entry => entry.id === dialog.room.id) ?? dialog.room
    return <RoomDetails key={room.id} room={room} cover={dialog.cover} onBack={() => setDialog(undefined)}
      onSettings={() => onOpen(room, true)}
      onMembersChanged={reload}
      onChat={() => onOpen(room)} onScreening={action => onScreening(room.id, action)} />
  }
  return <section className="rooms-app" aria-label="Rooms directory">
    <RoomDirectoryToolbar query={query} onSearch={setQuery} onJoin={() => open({ mode: 'join' })} onCreate={() => open({ mode: 'create' })} />
    <WindowContent className="rooms-app-grid">
      {ordered.map(room => <RoomCard key={room.id} name={room.name} portrait={room.portrait} featured={room === featured}
        cover={room === featured ? featuredRoomCover : roomCover(room.id)}
        description={room.presenceUnavailable ? 'Screening status unavailable' : room.screeningViewers !== undefined ? formatCount(room.screeningViewers, 'watching')
          : room.memberCount !== undefined ? formatCount(room.memberCount, 'member', 'members') : room.role === 'master' ? 'You manage this room' : 'Room member'}
        onOpen={() => open({ mode: 'room', room, cover: room === featured ? featuredRoomCover : undefined })} />)}
      {!rooms && !failed && <RoomCardsSkeleton featured={!search} />}
      {failed && <div className="col-span-full p-2"><Feedback tone="error" onRetry={reload}>
        {rooms ? 'Room activity may be out of date.' : 'Couldn’t load rooms.'}
      </Feedback></div>}
      {rooms && !ordered.length && !failed && <div className="rooms-app-empty">
        <Feedback>{search ? 'No matching rooms.' : 'Create or join a room to get started.'}</Feedback>
      </div>}
    </WindowContent>
    <Dialog open={Boolean(dialog)} dismissible={!busy} onOpenChange={open => { if (!open && !busy) setDialog(undefined) }}>
      {dialog && <RoomEntryForm key={dialog.mode} mode={dialog.mode} busy={busy} error={error} onSubmit={submit}
        maxLength={dialog.mode === 'create' ? 100 : 64}
        description={dialog.mode === 'create' ? 'Give your group a name.' : 'Enter the invite code you received.'} />}
    </Dialog>
  </section>
}
