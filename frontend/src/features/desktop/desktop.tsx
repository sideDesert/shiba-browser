import { CopyCodeButton } from '../../shared/ui/copy-code-button'
import { useEffect, useEffectEvent, useState } from 'react'
import { Outlet, useNavigate } from '@tanstack/react-router'
import { Button } from '@ui-sdk/react/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog'
import { Input } from '@ui-sdk/react/input'
import { AltArrowLeftIcon, CopyIcon } from '@solar-icons/react/linear'
import { IconTooltipButton } from '../../shared/ui/icon-tooltip-button'
import type { AppId } from './apps'
import { useWindows } from './windows'
import { FriendsApp } from '../friends/friends-app'
import { LiveRooms } from '../rooms/live-rooms'
import type { LiveRoom } from '../rooms/live-api'
import { CinemaTitlebar, ScreeningIntent, type ScreeningAction } from '../rooms/screening-intent'
import { ChatInbox, type Conversation } from '../rooms/chat/chat-inbox'
import { LiveCinema } from '../cinema/live-cinema'
import { Workspace } from './workspace'

export function Desktop({ userId, roomId, room }: { userId?: string; roomId?: string; room?: LiveRoom }) {
  const navigate = useNavigate()
  const windows = useWindows(Boolean(roomId))
  const [showDirectory, setShowDirectory] = useState(!roomId)
  const [titlebar, setTitlebar] = useState<HTMLSpanElement | null>(null)
  const [intent, setIntent] = useState<{ roomId: string; action: ScreeningAction }>()
  const [conversation, setConversation] = useState<Conversation>()
  const [contactsOpen, setContactsOpen] = useState(false)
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
    if (id === 'chat') { setContactsOpen(false); setConversation(undefined) }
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

  function openGroupChat(selected: LiveRoom) {
    setConversation({ kind: 'group', room: selected })
    windows.open('chat')
  }

  const screening = !showDirectory && room
  const cinemaWindow = windows.windows.find(window => window.id === 'browser')
  const directoryVisible = showDirectory || !roomId
  return <Workspace windows={{ ...windows, close }} 
    cinemaTitle={screening ? screening.name : undefined}
    cinemaActions={!directoryVisible && <>
      <span className="contents" ref={setTitlebar} />
      <IconTooltipButton data-variant="ghost" className="shiba-button shiba-icon-button" aria-label="Back to Cinema" tooltipSide="bottom"
        onClick={() => setShowDirectory(true)}><AltArrowLeftIcon size={15} aria-hidden="true" /></IconTooltipButton>
      {screening && <IconTooltipButton data-variant="ghost" className="shiba-button shiba-icon-button" aria-label="Invite" tooltipSide="bottom"
        onClick={() => setInviteOpen(true)}><CopyIcon size={14} aria-hidden="true" /></IconTooltipButton>}
    </>}
    renderApp={id => {
      if (id === 'browser') return <>
        <LiveCinema visible={directoryVisible} refresh={Boolean(cinemaWindow && !cinemaWindow.minimized)}
          returnToScreening={roomId ? () => setShowDirectory(false) : undefined}
          onScreening={openScreening} openRooms={() => windows.open('rooms')} />
        {roomId && <div className="h-full" hidden={directoryVisible}>
          <CinemaTitlebar value={titlebar}>
          <ScreeningIntent value={intent && { ...intent,
            consume: () => setIntent(pending => pending === intent ? undefined : pending) }}><Outlet /></ScreeningIntent>
          </CinemaTitlebar>
        </div>}
        {room && <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
          <DialogContent className="cinema-dialog">
            <DialogTitle>Invite to {room.name}</DialogTitle>
            <DialogDescription>Share this code with someone you want to watch with.</DialogDescription>
            <Input aria-label="Screening invite code" value={room.inviteCode} readOnly />
            <div className="cinema-dialog-actions">
              <DialogClose className="shiba-button">Done</DialogClose>
              <CopyCodeButton key={room.inviteCode} value={room.inviteCode} />
            </div>
          </DialogContent>
        </Dialog>}
      </>
      if (id === 'rooms') return <LiveRooms onOpen={openGroupChat} onScreening={openScreening} />
      return <>
        <ChatInbox selected={conversation} select={setConversation} userId={userId}
          contactsOpen={contactsOpen} openContacts={() => setContactsOpen(true)} onScreening={openScreening} />
        <Dialog open={contactsOpen} onOpenChange={setContactsOpen}>
          <DialogContent className="cinema-dialog">
            <DialogTitle>Contacts</DialogTitle>
            <FriendsApp />
            <div className="cinema-dialog-actions"><DialogClose className="shiba-button">Done</DialogClose></div>
          </DialogContent>
        </Dialog>
      </>
    }} />
}
