import { useQueryClient } from '@tanstack/react-query'
import { roomList } from '../rooms/use-live-room-list'
import { CinemaTitleActions } from '../cinema/cinema-directory'
import { RoomInviteDialog } from '../rooms/room-dialogs'
import { useEffect, useEffectEvent, useState } from 'react'
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import type { AppId } from './apps'
import { useWindows } from './windows'
import type { Person } from '../friends/friends-schema'
import { useFriends } from '../friends/use-friends'
import { ReadingChat, useNotifications } from './use-notifications'
import type { FriendsSection } from '../friends/friends-directory'
import { FriendsApp } from '../friends/friends-app'
import { toast } from '../../components/ui/toast'
import { LiveRooms } from '../rooms/live-rooms'
import type { LiveRoom } from '../rooms/live-api'
import { CinemaTitlebar, ScreeningIntent, type ScreeningAction } from '../rooms/screening-intent'
import { ChatInbox, type Conversation } from '../rooms/chat/chat-inbox'
import { ScreeningRoomPending } from '../rooms/screening-room-pending'
import { LiveCinema } from '../cinema/live-cinema'
import { Workspace } from './workspace'
import { NotificationPanel } from './notification-panel'
import { useNotificationCount } from './notifications'

export function Desktop({ userId, roomId, room }: { userId?: string; roomId?: string; room?: LiveRoom }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const windows = useWindows(Boolean(roomId))
  const [showDirectory, setShowDirectory] = useState(!roomId)
  const [titlebar, setTitlebar] = useState<HTMLSpanElement | null>(null)
  const [intent, setIntent] = useState<{ roomId: string; action: ScreeningAction }>()
  const [conversation, setConversation] = useState<Conversation>()
  const [removedRoom, setRemovedRoom] = useState<{ id: string }>()
  const [friendsSection, setFriendsSection] = useState<FriendsSection>('Friends')
  function openFriends(section: FriendsSection) {
    setFriendsSection(section)
    windows.open('friends')
  }
  const [chatSettingsOpen, setChatSettingsOpen] = useState(false)
  const notifications = useNotifications(userId, item => {
    if (item.kind === 'request') return openFriends('Requests')
    if (item.kind === 'direct') {
      return openDirectChat({ id: item.target, name: item.name })
    }
    void client.fetchQuery(roomList).then(rooms => {
      const target = rooms.find(entry => entry.id === item.target)
      if (target) openGroupChat(target)
      else toast.error('Room no longer available')
    }).catch(() => toast.error('Couldn’t open room'))
  })
  const requestIds = notifications.requests && notifications.requests.map(entry => entry.id).join(',')
  const friends = useFriends(requestIds, windows.active === 'friends')
  const requestCount = notifications.requests ? notifications.requests.length : friends.contacts && friends.contacts.received.length
  useNotificationCount(requestCount === undefined ? undefined : requestCount + notifications.chatCount, roomId ?? '/')
  const contactsOpen = windows.active === 'friends'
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

  function openDirectChat(person: Person) {
    setChatSettingsOpen(false)
    setConversation({ kind: 'direct', person })
    windows.open('chat')
  }

  function openGroupChat(selected: LiveRoom, settings = false) {
    setChatSettingsOpen(settings)
    setConversation({ kind: 'group', room: selected })
    windows.open('chat')
  }

  const openingScreening = useRouterState({ select: state => Boolean(intent && state.isLoading &&
    intent.roomId !== roomId && state.location.pathname === '/rooms/' + intent.roomId) })
  const screening = !showDirectory && !openingScreening && room
  const canInvite = screening && screening.role !== 'member'
  function inviteFriends() { setInviteOpen(true) }
  const cinemaWindow = windows.windows.find(window => window.id === 'browser')
  const directoryVisible = showDirectory || (!roomId && !openingScreening)
  return <Workspace renderNotifications={mobile => <NotificationPanel mobile={mobile} key={userId} {...notifications.panel} />}
    chatCount={notifications.chatCount} openRequests={() => openFriends('Requests')} requestCount={requestCount} windows={{ ...windows, close }}
    cinemaTitle={screening ? screening.name : undefined}
    cinemaActions={!directoryVisible && <>
      <span className="contents" ref={setTitlebar} />
      <CinemaTitleActions onBack={() => setShowDirectory(true)} onInvite={canInvite ? inviteFriends : undefined} />
    </>}
    renderApp={(id, _open, mobile) => {
      if (id === 'browser') return <>
        <LiveCinema visible={directoryVisible} refresh={Boolean(cinemaWindow && !cinemaWindow.minimized)}
          returnRoomId={room ? room.id : undefined} returnToScreening={() => setShowDirectory(false)}
          onScreening={openScreening} openRooms={() => windows.open('rooms')} />
        {openingScreening && !directoryVisible && <ScreeningRoomPending delayed />}
        {roomId && <div className="h-full" hidden={directoryVisible || openingScreening}>
          <CinemaTitlebar value={titlebar}>
          <ScreeningIntent value={intent && { ...intent,
            consume: () => setIntent(pending => pending === intent ? undefined : pending) }}>
            <ReadingChat value={windows.active === 'browser' && !directoryVisible && !openingScreening ? notifications.setReading : undefined}>
              <Outlet />
            </ReadingChat>
          </ScreeningIntent>
          </CinemaTitlebar>
        </div>}
        {canInvite && <RoomInviteDialog open={inviteOpen} onOpenChange={setInviteOpen} name={screening.name} roomId={screening.id} />}
      </>
      if (id === 'rooms') return <LiveRooms onOpen={openGroupChat} onScreening={openScreening} removedRoom={removedRoom}
        updatedRoom={conversation && conversation.kind === 'group' ? conversation.room : undefined} />
      if (id === 'friends') return <FriendsApp mobile={mobile} {...friends} onMessage={openDirectChat}
        onRemoved={id => {
          if (conversation && conversation.kind === 'direct' && conversation.person.id === id) {
            setConversation(undefined)
            setChatSettingsOpen(false)
          }
        }}
        refresh={() => { friends.refresh(); void notifications.refetch() }} section={friendsSection} selectSection={setFriendsSection} />
      return <ReadingChat value={windows.active === 'chat' && !chatSettingsOpen ? notifications.setReading : undefined}>
        <ChatInbox unread={notifications.unread} selected={conversation} select={setConversation} userId={userId}
        settingsOpen={chatSettingsOpen} setSettingsOpen={setChatSettingsOpen}
        onRoomRemoved={id => {
          setRemovedRoom({ id })
          if (roomId === id) close('browser')
        }}
        contactsOpen={contactsOpen} openContacts={() => openFriends('Friends')} onScreening={openScreening} />
      </ReadingChat>
    }} />
}
