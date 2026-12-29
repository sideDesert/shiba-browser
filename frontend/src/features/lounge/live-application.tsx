import { aqua } from '../../application/lounge/aqua/styles'
import { useEffect, useLayoutEffect, useRef, useState, useReducer } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouteContext } from '@tanstack/react-router'
import { submitLogout } from '../desktop/logout'
import { ApplicationShell, clearAlertsBeforeExit } from '../../application/application'
import { Frame } from '../../application/lounge/aqua/frame'
import { Key, Rows, Toolbar, Panel, Folder, Screening, Members, Requests, type Request } from '../../application/lounge/aqua/parts'
import { Reveal } from '../../application/lounge/aqua/reveal'
import { PrepareSheet, Sheet, SheetActions, SheetEmpty, SheetLink, SheetSection } from '../../application/lounge/aqua/sheets'
import { LiveChat } from '../../application/lounge/aqua/live-chat'
import { useLiveScreening } from '../../application/lounge/aqua/live-screening'
import { useNotifications } from '../desktop/use-notifications'
import { useFriends } from '../friends/use-friends'
import { friendsApi } from '../friends/friends-api'
import type { CallInvite } from '../rooms/call-invite'
import { roomStatus } from '../rooms/room-contracts'
import { liveApi, type LiveRoom } from '../rooms/live-api'
import { activeCall, roomList, roomMembers } from '../rooms/room-queries'
import type { ChatKey, DraftSessions } from '../rooms/chat/room-chat'
import { InviteFriendsPanel } from '../rooms/room-invite'
import { AddRoomFriends } from '../rooms/add-room-friends'
import { toast } from '../../components/ui/toast'
import { IconPicker, useIdentity } from './identity'
import { FriendDirectory, MemberFriendship, RoomForm, MemberDetails } from './management'

import { useConnectDirect, useDirectSession } from './use-direct-session'
import { loungeNavigation, type Page } from './navigation'

function useChatHandler<Args extends unknown[]>(handler: (...args: Args) => void) {
  const current = useRef(handler)
  useLayoutEffect(() => { current.current = handler }, [handler])
  const [run] = useState(() => (...args: Args) => current.current(...args))
  return run
}

function usePanelMount() {
  const [mounted, setMounted] = useState(false)
  const [observe] = useState(() => (node: HTMLElement | null) => {
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setMounted(true)
    })
    observer.observe(node)
    return () => observer.disconnect()
  })
  return [mounted, mounted ? undefined : observe] as const
}

type Props = { userId?: string; routeRoom?: LiveRoom }
export function LiveApplication({ userId, routeRoom }: Props) {
  const navigate = useNavigate()
  const canUpload = useRouteContext({ from: '/_desktop', select: context => context.session!.canUploadPictures })
  const startLounge = useRouteContext({ from: '/_desktop', select: context => context.lounge })
  return <ConnectedLounge onLogout={clearAlertsBeforeExit} startLounge={startLounge} userId={userId} routeRoom={routeRoom} canUpload={canUpload}
    Shell={ApplicationShell} useScreening={useLiveScreening}
    leave={() => void navigate({ to: '/', replace: true })}
    enter={roomId => void navigate({ to: '/rooms/$roomId', params: { roomId } })} />
}

export function ConnectedLounge({ onLogout, startLounge, userId, routeRoom, canUpload, Shell, useScreening, enter, leave }: Props & {
  onLogout?: () => Promise<void>
  startLounge?: boolean
  canUpload: boolean
  Shell: typeof ApplicationShell
  useScreening: typeof useLiveScreening
  enter?: (id: string) => void
  leave?: () => void
}) {
  const client = useQueryClient()
  const [navigation, mountNavigation] = usePanelMount()
  const [sidebar, mountSidebar] = usePanelMount()
  const [visible, setVisible] = useState(false)
  const [launch, setLaunch] = useState(startLounge ? 1 : 0)
  const [{ selected, page, trail, finding, routeId }, dispatch] = useReducer(loungeNavigation, {})
  const show = (page?: Page) => {
    if (page === 'Invites') void invitations.refetch()
    dispatch({ type: 'sheet', page })
  }
  const [drafts] = useState<DraftSessions>(() => new Map())
  useLayoutEffect(() => () => {
    for (const draft of drafts.values()) {
      if (draft.controls().sending || draft.controls().queued) draft.discard()
    }
  }, [drafts, userId])
  const [watchRoom, setWatchRoom] = useState<string>()
  const [callRoomId, setCallRoomId] = useState<string>()
  const followRooms = visible || !!routeRoom || !!watchRoom || !!callRoomId
  const rooms = useQuery({
    ...roomList,
    enabled: query => followRooms || query.state.data === undefined,
    staleTime: 2000,
    notifyOnChangeProps: watchRoom ? ['data', 'status', 'isFetching'] : ['data', 'status'],
  })
  const notifications = useNotifications(userId, routeRoom ? routeRoom.id : '/', item => {
    setLaunch(n => n + 1)
    if (item.kind === 'request' || item.invite) show('Invites')
    else choose(item.kind + ':' + item.target)
  })
  const invitations = useQuery({
    queryKey: ['room-invitations', userId], queryFn: ({ signal }) => liveApi.invitations(signal),
    enabled: visible, retry: false, refetchInterval: page === 'Invites' ? 4000 : 15000,
  })
  const directSelected = selected && selected.kind === 'direct'
  const needContacts = visible || !!routeRoom || !!directSelected || !!rooms.data && !rooms.data.length
  const friends = useFriends(notifications.requestIds, needContacts)
  const contacts = friends.contacts
  const groups = rooms.data ?? []
  const peers = contacts ? contacts.friends : []
  const nextId = routeRoom && routeRoom.id
  if (routeId !== nextId) dispatch({ type: 'route', id: nextId })
  const callRoom = groups.find(r => r.id === callRoomId)
  const current = selected ?? routeRoom
  const direct = directSelected && peers.find(p => p.id === selected.id)
  const listed = current && groups.find(r => r.id === current.id)
  const lostAccess = !!routeRoom && rooms.isSuccess && !groups.some(r => r.id === routeRoom.id)
  useEffect(() => {
    if (lostAccess && leave) leave()
  }, [lostAccess, leave])
  const selectedRoom = direct || lostAccess || directSelected && !contacts ? undefined : listed ?? routeRoom ?? groups[0]
  const advertised = selectedRoom && roomStatus(selectedRoom)
  const needsVerification = advertised === 'call' || advertised === 'screening'
  const verifyId = visible && needsVerification && selectedRoom ? selectedRoom.id : undefined
  const verified = useQuery({
    ...activeCall(verifyId ?? ''), enabled: !!verifyId, gcTime: 0,
    refetchInterval: query => verifyId && !query.state.data ? 5000 : false,
  })
  const checking = needsVerification && (!verifyId || verified.isPending)
  let room = selectedRoom
  if (room && (rooms.isError || !rooms.data || checking || (verifyId && verified.isError))) {
    room = { ...room, presenceUnavailable: true, screeningViewers: undefined }
  } else if (room && verifyId && verified.data === null) {
    room = { ...room, screeningState: 'idle', screeningViewers: undefined }
  }
  const peer = direct || (room ? undefined : peers[0])
  const name = room ? room.name : peer ? peer.name : 'Lounge'
  const key: ChatKey | '' = room ? `group:${room.id}` : peer ? `direct:${peer.id}` : ''
  const showMembers = sidebar || page === 'Members'
  const hostId = room && roomStatus(room) === 'screening' ? room.screeningHostId : undefined
  const needRoster = !!hostId || showMembers || page === 'Invite' || page === 'Add friends'
    || (typeof page === 'object' && page.kind === 'info')
  const roster = useQuery({
    ...roomMembers(room ? room.id : ''), enabled: visible && !!room && (needRoster || room.memberCount === undefined),
  })
  const members = room ? roster.data ?? [] : peer ? [peer] : []
  const host = hostId && members.find(person => person.id === hostId)
  const received = contacts ? contacts.received : []
  const privateCall = useDirectSession(userId, () => {
    setLaunch(n => n + 1)
    show('Direct call')
  }, id => choose('direct:' + id))
  const session = privateCall.session
  const caller = session ? session.peer : peer && peer.id
  const showCaller = page === 'Direct call' || page === 'Call or screen' || (page === 'Invites' && !!session)
  const listedMembers = showMembers ? members : []
  const listedPeers = navigation || page === 'New Chat' ? peers : []
  const listedRequests = navigation || page === 'Invites' ? received : []
  const { icon } = useIdentity([
    ...(host ? [host.id] : []), ...listedMembers.map(p => p.id), ...listedPeers.map(p => p.id), ...listedRequests.map(r => r.person.id),
    ...(showCaller && caller ? [caller] : []),
  ], visible)
  const participants = listedMembers.map(({ id, name }) => {
    const self = id === userId
    const relation = contacts && contacts.relationships.get(id)
    return { id, name: self ? 'You' : name, self, friend: relation && relation.kind === 'friend', icon: icon(id) }
  })
  const pending = listedRequests.map(({ id, person }) => ({
    id, name: person.name, icon: icon(person.id),
  }))
  const respond = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => friendsApi.act(accept ? 'accept' : 'reject', id),
    onSuccess: (_, { id, accept }) => {
      const request = received.find(r => r.id === id)
      if (accept && request) choose('direct:' + request.person.id)
      else show()
    },
    onError: error => { toast.error(error.message) },
    onSettled: () => { friends.refresh(); void notifications.refetch() },
  })

  function exitRoom() {
    if (routeRoom && leave) leave()
  }
  function choose(value: string) {
    const [kind, id] = value.split(':')
    if (!callRoom && routeRoom && routeRoom.id !== id) exitRoom()
    dispatch({ type: 'choose', selected: { kind: kind === 'group' ? 'group' : 'direct', id } })
  }
  function removed(id: string) {
    const draft = drafts.get(`group:${id}`)
    if (draft) draft.discard()
    client.setQueryData(roomList.queryKey, old => old && old.filter(r => r.id !== id))
    client.removeQueries({ queryKey: ['room', id] })
    if (room && room.id === id) {
      if (!callRoom || callRoom.id === id) exitRoom()
      dispatch({ type: 'choose' })
    }
    void rooms.refetch()
  }

  const away = callRoom && (!room || callRoom.id !== room.id)
  const awayFromDirect = !!privateCall.room && !!session && (!peer || peer.id !== session.peer)
  const [browsing, setBrowsing] = useState(false)
  function restoreScreening() {
    if (privateCall.room && session) choose('direct:' + session.peer)
    else if (callRoom) choose('group:' + callRoom.id)
    setBrowsing(false)
    setLaunch(n => n + 1)
  }
  const call = useScreening({
    background: browsing || away || awayFromDirect,
    browse: () => setBrowsing(true),
    restore: restoreScreening,
    inviteDirect: !!privateCall.room && !!session && session.accepted && !session.guest,
    room: privateCall.room ?? callRoom ?? room,
    onLeave: privateCall.room ? privateCall.end : () => { setCallRoomId(undefined); exitRoom() },
    onStart: () => {
      if (privateCall.room || !room || callRoom) return
      setCallRoomId(room.id)
      if (!routeRoom && enter) enter(room.id)
    },
  })
  useEffect(() => {
    if (!call.streaming || !call.inCall) setBrowsing(false)
    else if (!visible) setBrowsing(true)
  }, [visible, call.streaming, call.inCall])
  useConnectDirect(privateCall.room && privateCall.room.id, privateCall.mode, call.start)
  useEffect(() => {
    if (callRoomId && !callRoom && rooms.isSuccess) setCallRoomId(undefined)
  }, [callRoomId, callRoom, rooms.isSuccess])
  const invites = (invitations.data ?? []).filter(i => !groups.some(group => group.id === i.id))
  const showInvites = !room && !direct && !session && invites.length > 0
  const join = useMutation({
    mutationFn: (invite: typeof invites[number]) => {
      if (invite.streaming) void import('livekit-client').catch(() => {})
      return liveApi.joinRoom(invite.code)
    },
    onSuccess: async (joined, invite) => {
      await client.cancelQueries({ queryKey: roomList.queryKey })
      client.setQueryData(roomList.queryKey, old => [joined, ...(old ?? []).filter(r => r.id !== joined.id)])
      void client.invalidateQueries({ queryKey: roomList.queryKey })
      choose('group:' + joined.id)
      if (invite.streaming && joined.id === invite.id) setWatchRoom(joined.id)
    },
    onError: error => toast.error(error.message),
    onSettled: () => { void invitations.refetch() },
  })
  const checkingWatchRoom = watchRoom && (rooms.isFetching || checking)
  useEffect(() => {
    if (!watchRoom) return
    if (visible && checkingWatchRoom) return
    setWatchRoom(undefined)
    if (visible && room && room.id === watchRoom && !call.inCall && roomStatus(room) === 'screening') call.start()
  }, [visible, watchRoom, checkingWatchRoom, room, call])
  const [acceptedCall, setAcceptedCall] = useState<{ roomId: string; callId: string }>()
  const acceptCall = useMutation({
    mutationFn: async (invite: CallInvite) => {
      if (call.inCall) throw new Error('Leave your current call before joining another.')
      const joined = 'code' in invite ? await liveApi.joinRoom(invite.code) : groups.find(group => group.id === invite.roomId)
      if (!joined) throw new Error('You no longer have access to this room.')
      if (await liveApi.activeCall(joined.id) !== invite.callId) throw new Error('This call invitation has expired.')
      return joined
    },
    onSuccess: async (joined, invite, source) => {
      if (call.inCall || key !== source || !visible) return
      await client.cancelQueries({ queryKey: roomList.queryKey })
      client.setQueryData(roomList.queryKey, old => [joined, ...(old ?? []).filter(r => r.id !== joined.id)])
      choose('group:' + joined.id)
      setAcceptedCall({ roomId: joined.id, callId: invite.callId })
    },
    onSettled: () => { void client.invalidateQueries({ queryKey: roomList.queryKey }) },
    onMutate: () => key,
    onError: error => toast.error(error.message),
  })
  useEffect(() => {
    if (!acceptedCall) return
    setAcceptedCall(undefined)
    if (visible && room && room.id === acceptedCall.roomId && !call.inCall) call.start('join', acceptedCall.callId)
  }, [acceptedCall, call, room, visible])

  const joinCall = useChatHandler((invite: CallInvite) => {
    if (!acceptCall.isPending) acceptCall.mutate(invite)
  })
  const onDeleted = useChatHandler((id: string) => {
    if (room && room.id === id) removed(id)
  })
  const [closeSearch] = useState(() => () => dispatch({ type: 'search' }))
  const thread = key ? <LiveChat key={key} acceptCall={joinCall}
      report={visible && !page ? notifications.setReading : undefined}
      finding={finding === key} closeSearch={closeSearch} drafts={drafts} userId={userId} source={key}
      onDeleted={onDeleted} />
    : <div className={aqua.empty}>
      {rooms.isError || friends.error
        ? <Key onClick={() => { void rooms.refetch(); friends.refresh() }}>Retry</Key>
        : rooms.isPending || !contacts ? 'Loading…'
        : <Key onClick={() => show('Rooms')}>Create or join a room</Key>}
    </div>

  const callSize = away || awayFromDirect ? undefined : call.callSize
  const status = callSize ? (call.streaming ? 'screening' : 'call')
    : room && roomStatus(room)
  const listedRooms = navigation || page === 'Rooms' || page === 'New Chat' ? groups : []
  const roomRows = listedRooms.map(r => ({ status: room && r.id === room.id ? status : rooms.isError ? 'unavailable' : roomStatus(r), id: 'group:' + r.id, name: r.name, unread: notifications.unread.get('group:' + r.id), icon: 'film' as const }))
  const friendRows = listedPeers.map(p => ({ id: 'direct:' + p.id, name: p.name, unread: notifications.unread.get('direct:' + p.id), icon: icon(p.id) }))
  const details = (request: Request) => show({ kind: 'request', request })
  const admin = !!room && room.role === 'admin'
  const selection = { selected: key, choose }
  const retryMembers = <Key onClick={() => void roster.refetch()}>Retry members</Key>
  function closeLounge() {
    if (privateCall.owned) privateCall.end()
    exitRoom()
  }
  const logout = onLogout && <form className="grid" method="post" action="/auth/logout"
    onSubmit={event => submitLogout(event, () => {
      closeLounge()
      return onLogout()
    })}>
    <Key type="submit">Log out</Key>
  </form>
  const retryFriends = <Key onClick={friends.refresh}>Retry friends</Key>
  const changeIcon = <SheetLink icon="star" open={() => show('My icon')}>Change my icon</SheetLink>
  const group = { canUpload, room, userId, removed }
  const directory = { contacts, refresh: friends.refresh, choose }

  function content(view: Page) {
    if (view === 'Direct call' || view === 'Call or screen') {
      if (session) {
        const type = session.mode === 'call' ? 'call' : 'screening'
        const hint = session.solo ? 'Screening alone' : session.accepted ? privateCall.owned ? 'Connecting…' : 'Active in another tab'
          : session.outgoing ? 'Waiting for an answer…' : session.guest ? 'Join an ongoing ' + type : 'Incoming ' + type
        return <>
          <SheetEmpty icon={icon(session.peer)} hint={hint}>{session.name}</SheetEmpty>
          <SheetActions>
            <Key disabled={privateCall.busy} onClick={() => { privateCall.end(); show() }}>
              {session.solo ? 'End screening' : session.accepted ? session.guest ? 'Leave call' : 'End call' : session.outgoing ? 'Cancel' : 'Decline'}
            </Key>
            {!session.accepted && !session.outgoing && <Key primary disabled={privateCall.busy || call.inCall}
              onClick={() => privateCall.act({ action: 'accept', id: session.id })}>Accept</Key>}
          </SheetActions>
          {call.inCall && !session.outgoing && !session.accepted && <p>Leave your current call to accept.</p>}
        </>
      }
      if (!peer || view === 'Direct call') return 'No pending call.'
      return <>
        <SheetEmpty icon={icon(peer.id)} hint="Microphone and camera start off.">{peer.name}</SheetEmpty>
        <SheetActions>
          <Key disabled={privateCall.busy} onClick={() => privateCall.act({ action: 'call', id: peer.id })}>Call</Key>
          <Key primary disabled={privateCall.busy} onClick={() => privateCall.act({ action: 'screening', id: peer.id })}>Start Screening</Key>
        </SheetActions>
      </>
    }
    if (typeof view === 'object') {
      if (view.kind === 'request') {
        const { name, id } = view.request
        const decide = (accept: boolean) => { if (id && !respond.isPending) respond.mutate({ id, accept }) }
        return <>
          <SheetEmpty icon={view.request.icon} hint="Sent you a friend request">{name}</SheetEmpty>
          <SheetActions>
            <Key disabled={respond.isPending} onClick={() => decide(false)}>Decline</Key>
            <Key primary disabled={respond.isPending} onClick={() => decide(true)}>Accept</Key>
          </SheetActions>
        </>
      }
      const member = members.find(p => p.id === view.id)
      if (!member) return <p>This member is no longer available.</p>
      return <MemberDetails {...group} member={member}>
        {member.id === userId ? changeIcon
          : friends.error ? retryFriends
          : <MemberFriendship id={member.id} {...directory} />}
      </MemberDetails>
    }
    if (view === 'Room settings') return room ? <MemberDetails {...group} key={room.id}>
      <SheetSection title="Members">
        <SheetLink icon="friends" open={() => show('Members')}>View members</SheetLink>
        {admin && <SheetLink icon="mail" open={() => show('Invite')}>Invite friends</SheetLink>}
      </SheetSection>
    </MemberDetails> : 'Room no longer available.'
    if (view === 'My icon') return userId ? <IconPicker id={userId} /> : 'Sign in to choose an icon.'
    if (view === 'Friends') return friends.error ? retryFriends : <FriendDirectory {...directory} />
    if ((view === 'Invite' || view === 'Add friends') && !admin) return 'Only room admins can invite friends.'
    if (view === 'Join room' || view === 'Create room') return <RoomForm join={view === 'Join room'} choose={choose} />
    if (view === 'Invite' && room) return <>
      {roster.data ? <SheetLink icon="friends" open={() => show('Add friends')}>Add friends</SheetLink>
        : roster.isError ? retryMembers : 'Loading members…'}
      <InviteFriendsPanel room={room} members={roster.data} />
    </>
    if (view === 'Add friends' && room)
      return !roster.data ? retryMembers : <AddRoomFriends roomId={room.id} roomName={room.name} members={roster.data} />
    return (matches: (name: string) => boolean, searching: boolean) => {
      if (view === 'Invites') {
        const rooms = invites.filter(i => matches(i.name) || matches(i.from))
        const requests = pending.filter(p => matches(p.name))
        return <>
          {session && <SheetLink icon={icon(session.peer)} open={() => show('Direct call')}>
            {session.name + (session.mode === 'call' ? ' · Call' : ' · Screening')}
          </SheetLink>}
          {rooms.length > 0 && <SheetSection title="Room invitations">
            {rooms.map(i => <div key={i.id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate">{i.name}</div>
                <div className={aqua.caption + ' truncate'}>From {i.from}</div>
              </div>
              <Key primary disabled={join.isPending} onClick={() => join.mutate(i)}>
                {join.isPending && join.variables.id === i.id ? 'Joining…' : i.streaming ? 'Join & Watch' : 'Join room'}
              </Key>
            </div>)}
          </SheetSection>}
          {requests.length > 0 && <SheetSection title="Friend requests">
            {requests.map(p => <SheetLink key={p.id} icon={p.icon} open={() => details(p)}>{p.name}</SheetLink>)}
          </SheetSection>}
          {invitations.isError ? <Key onClick={() => void invitations.refetch()}>Retry room invitations</Key>
            : invitations.isPending ? 'Loading invitations…'
            : !session && !rooms.length && !requests.length && <SheetEmpty icon="mail">{searching ? 'No matching invitations.' : 'No pending invitations'}</SheetEmpty>}
        </>
      }
      if (view === 'Members') {
        if (room && roster.isError) return retryMembers
        if (room && roster.isPending) return 'Loading members…'
        const entries = participants.filter(p => matches(p.name))
        if (!entries.length) return <SheetEmpty icon="friends">No matching members.</SheetEmpty>
        return entries.map(person => <SheetLink key={person.id} icon={person.icon}
          open={() => show({ kind: 'info', id: person.id })}>{person.name}</SheetLink>)
      }
      const roomsOnly = view === 'Rooms'
      const results = (roomsOnly ? roomRows : [...roomRows, ...friendRows]).filter(p => matches(p.name))
      return <>
        {results.length ? <div className="grid min-w-0"><Rows entries={results} {...selection} /></div>
          : <SheetEmpty icon={roomsOnly ? 'rooms' : 'friends'}>{searching
            ? roomsOnly ? 'No matching rooms.' : 'No matching conversations.'
            : roomsOnly ? 'No rooms yet' : 'No conversations yet'}</SheetEmpty>}
        {roomsOnly ? <>
          {away && !searching && <SheetLink icon="film" open={() => {
            choose('group:' + callRoom.id)
            show('Room settings')
          }}>{callRoom.name + ' · Settings'}</SheetLink>}
          {room && !searching && <SheetLink icon="film" open={() => show('Room settings')}>{room.name + ' · Settings'}</SheetLink>}
          <SheetActions>
            <Key onClick={() => show('Create room')}>Create room</Key>
            <Key onClick={() => show('Join room')}>Join room</Key>
          </SheetActions>
          {logout && <div className="grid @min-[536px]/aqua:hidden [@container_aqua_(height_<_340px)]:grid">{logout}</div>}
        </> : <div className="grid min-w-0 border-t border-(--rim) pt-(--space-em-50)">
          <SheetLink icon="friends" open={() => show('Friends')}>Find friends</SheetLink>
          <SheetLink icon="rooms" open={() => show('Rooms')}>Rooms</SheetLink>
          {key && <SheetLink icon="file" open={() => dispatch({ type: 'search', key })}>Search this chat</SheetLink>}
        </div>}
      </>
    }
  }

  const title = typeof page === 'object' ? page.kind === 'request' ? 'Friend request' : 'Member info' : page === 'Invite' ? 'Invite to ' + name : page
  const count = room && (!showMembers || !roster.data) ? room.memberCount ?? members.length : members.length
  return <Shell openLounge={routeRoom ? routeRoom.id + ':' + launch : launch ? String(launch) : undefined}
    onLoungeVisible={setVisible} onCloseLounge={closeLounge} notices={notifications.notices} notificationCount={notifications.notificationCount}
    appStatus={{ Lounge: { text: room ? count + ' members' : peer ? 'Direct chat' : 'Lounge', action: call.watching ? undefined :
      { label: count + ' members', open: () => show('Members') } } }}
    floatingScreening={call.floating} loungeDock={call.dock}
    lounge={<Frame overlay={call.invitation} watching={call.watching} screen={call.screen(call.watching ? thread : null)}>
      <Toolbar host={host ? { name: host.name, icon: icon(host.id) } : undefined}
        directLabel={call.floating ? 'Return to Screening' : away || awayFromDirect ? 'Return to Call' : peer && !call.inCall && !showInvites ? privateCall.label : undefined}
        showInvites={showInvites} count={received.length + invites.length + (session && !session.solo && !session.accepted ? 1 : 0)} status={status} open={show} current={title}
        inCall={call.inCall} busy={!call.floating && !away && !awayFromDirect && (call.busy || (!call.inCall && checking))} screen={() => {
          if (call.floating) restoreScreening()
          else if (away) choose('group:' + callRoom.id)
          else if (awayFromDirect && session) choose('direct:' + session.peer)
          else if (showInvites) show('Invites')
          else if (peer && !call.inCall) show(session ? 'Direct call' : 'Call or screen')
          else if (privateCall.room) call.start()
          else if (!room) show(invites.length ? 'Invites' : 'Rooms')
          else if (!call.inCall && status === 'unavailable') {
            if (verifyId && verified.isError) void verified.refetch()
            void rooms.refetch()
          } else call.start()
        }} />
      <div className={aqua.body} data-watch="false">
        <aside ref={mountNavigation} className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-(--aq-gap)">
          <div className={aqua.stack + ' ' + aqua.nav}>
            {navigation && <>
              <Panel title="Conversations">
                <Folder title="Rooms" entries={roomRows} {...selection} />
                <Folder title="Direct" entries={friendRows} {...selection} />
              </Panel>
              <Panel title="Requests"><Requests items={pending} open={details} /></Panel>
            </>}
          </div>
          {logout}
        </aside>
        <Panel center title={name} selection={selected}>{!call.watching && thread}</Panel>
        <aside ref={mountSidebar} className={aqua.stack}>
          {sidebar && <>
            <Panel title={'Members (' + count + ')'}>{roster.isError && room
              ? <div className={aqua.empty}><Key onClick={() => void roster.refetch()}>Retry</Key></div>
              : <Members key={key} members={participants} invite={admin} show={show} message={choose} />}</Panel>
            <Panel title="Screening"><Screening status={status} viewers={callSize ?? (room && room.screeningViewers)} /></Panel>
          </>}
        </aside>
      </div>
      <PrepareSheet opened={!!page} />
      <Reveal className={aqua.dialogMount}>{page && title && <Sheet key={title} title={title} close={() => show()} back={trail && trail.length ? () => dispatch({ type: 'back' }) : undefined}>
        {content(page)}
      </Sheet>}</Reveal>
    </Frame>} />
}
