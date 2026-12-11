import { CinemaTitleActions } from '../cinema/cinema-directory'
import { RoomInviteDialog } from '../rooms/room-dialogs'
import { RoomInviteQR } from '../rooms/room-invite-qr'
import { useEffect, useEffectEvent, useState } from 'react'
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import type { AppId } from './apps'
import { useWindows } from './windows'
import { useFriends } from '../friends/use-friends'
import type { FriendsSection } from '../friends/friends-directory'
import { FriendsApp } from '../friends/friends-app'
import { LiveRooms } from '../rooms/live-rooms'
import type { LiveRoom } from '../rooms/live-api'
import { CinemaTitlebar, ScreeningIntent, type ScreeningAction } from '../rooms/screening-intent'
import { ChatInbox, type Conversation } from '../rooms/chat/chat-inbox'
import { ScreeningRoomPending } from '../rooms/screening-room-pending'
import { LiveCinema } from '../cinema/live-cinema'
import { Workspace } from './workspace'

export function Desktop({ userId, roomId, room }: { userId?: string; roomId?: string; room?: LiveRoom }) {
  const navigate = useNavigate()
  const windows = useWindows(Boolean(roomId))
  const [showDirectory, setShowDirectory] = useState(!roomId)
  const [titlebar, setTitlebar] = useState<HTMLSpanElement | null>(null)
  const [intent, setIntent] = useState<{ roomId: string; action: ScreeningAction }>()
  const [conversation, setConversation] = useState<Conversation>()
  const [friendsSection, setFriendsSection] = useState<FriendsSection>('Friends')
  function openFriends(section: FriendsSection) {
    setFriendsSection(section)
    windows.open('friends')
  }
  const friends = useFriends()
  const contactsOpen = windows.active === 'friends'
  const [chatSettingsOpen, setChatSettingsOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const showRoom = useEffectEvent(() => {
    windows.open('browser')
    setShowDirectory(false)
  })
  useEffect(() => {
    if (roomId) showRoom()
  }, [roomId])

  function close(id: AppId) {
    windows.close(id)
    if (id === 'friends') setFriendsSection('Friends')
    if (id === 'chat') { setConversation(undefined); setChatSettingsOpen(false) }
    if (id === 'browser') {
      setIntent(undefined)
      setShowDirectory(true)
      setInviteOpen(false)
      if (roomId) void navigate({ to: '/', replace: true })
    }
  }

  function openScreening(id: string, action: ScreeningAction) {
    setIntent({ roomId: id, action })
    windows.open('browser')
    setShowDirectory(false)
    void navigate({ to: '/rooms/$roomId', params: { roomId: id }, search: previous => id === roomId ? previous : {} })
  }

  function openGroupChat(selected: LiveRoom, settings = false) {
    setChatSettingsOpen(settings)
    setConversation({ kind: 'group', room: selected })
    windows.open('chat')
  }

  const openingScreening = useRouterState({ select: state => Boolean(intent && state.isLoading &&
    intent.roomId !== roomId && state.location.pathname === '/rooms/' + intent.roomId) })
  const screening = !showDirectory && !openingScreening && room
  const cinemaWindow = windows.windows.find(window => window.id === 'browser')
  const directoryVisible = showDirectory || (!roomId && !openingScreening)
  return <Workspace openRequests={() => openFriends('Requests')} requestCount={friends.contacts && friends.contacts.received.length} windows={{ ...windows, close }}
    cinemaTitle={screening ? screening.name : undefined}
    cinemaActions={!directoryVisible && <>
      <span className="contents" ref={setTitlebar} />
      <CinemaTitleActions onBack={() => setShowDirectory(true)} onInvite={screening ? () => setInviteOpen(true) : undefined} />
    </>}
    renderApp={id => {
      if (id === 'browser') return <>
        <LiveCinema visible={directoryVisible} refresh={Boolean(cinemaWindow && !cinemaWindow.minimized)}
          returnToScreening={roomId ? () => setShowDirectory(false) : undefined}
          onScreening={openScreening} openRooms={() => windows.open('rooms')} />
        {openingScreening && !directoryVisible && <ScreeningRoomPending delayed />}
        {roomId && <div className="h-full" hidden={directoryVisible || openingScreening}>
          <CinemaTitlebar value={titlebar}>
          <ScreeningIntent value={intent && { ...intent,
            consume: () => setIntent(pending => pending === intent ? undefined : pending) }}><Outlet /></ScreeningIntent>
          </CinemaTitlebar>
        </div>}
        {room && <RoomInviteDialog open={inviteOpen} onOpenChange={setInviteOpen} name={room.name} code={room.inviteCode}>
          <RoomInviteQR code={room.inviteCode} />
        </RoomInviteDialog>}
      </>
      if (id === 'rooms') return <LiveRooms onOpen={openGroupChat} onScreening={openScreening}
        updatedRoom={conversation && conversation.kind === 'group' ? conversation.room : undefined} />
      if (id === 'friends') return <FriendsApp {...friends} section={friendsSection} selectSection={setFriendsSection} />
      return <ChatInbox selected={conversation} select={setConversation} userId={userId}
        settingsOpen={chatSettingsOpen} setSettingsOpen={setChatSettingsOpen}
        contactsOpen={contactsOpen} openContacts={() => openFriends('Friends')} onScreening={openScreening} />
    }} />
}
