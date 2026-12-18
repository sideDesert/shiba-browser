import { CinemaDirectory, CinemaTitleActions } from '../../cinema/cinema-directory'
import { RoomInviteDialog } from '../../rooms/room-dialogs'
import { useState } from 'react'
import { Button } from '../../../components/ui/button'
import { ClapperboardIcon } from '@solar-icons/react/linear'
import { Window } from '../../../components/ui/window'
import { RoomLayout } from '../room-layouts/room-layout'
import { participantInitials, type CinemaRoom } from '../../cinema/cinema-data'
import { participantPortrait, people, type PreviewRoom } from './cinema-data'
import '../../cinema/cinema.css'
import './cinema-preview.css'

export function Cinema({ initialRooms, initialRoomId = null, active = true, onFocus, onClose, onMinimize }: {
  initialRooms: PreviewRoom[]
  initialRoomId?: string | null
  active?: boolean
  onFocus?: () => void
  onClose?: () => void
  onMinimize?: () => void
}) {
  const [rooms, setRooms] = useState(() => initialRooms.map(room => room.id === initialRoomId && !room.screening
    ? { ...room, screening: { title: 'Room screening', viewers: [] } } : room))
  const [activeRoomId, setActiveRoomId] = useState(initialRoomId)
  const [showScreening, setShowScreening] = useState(Boolean(initialRoomId))
  const [windowState, setWindowState] = useState<'open' | 'minimized' | 'closed'>('open')
  const [maximized, setMaximized] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)

  const activeRoom = rooms.find(room => room.id === activeRoomId)
  const closed = windowState !== 'open'
  const activeScreening = activeRoom && activeRoom.screening
  const viewingScreening = showScreening && activeRoom && activeScreening

  function enterRoom(room: CinemaRoom) {
    if (!room.screening && !room.canStart) return
    setRooms(previous => {
      return previous.map(existing => {
        if (existing.id === room.id && !existing.screening) {
          return { ...existing, screening: { title: 'Room screening', viewers: [] } }
        }
        if (existing.id === activeRoomId && existing.id !== room.id && existing.screening && !existing.screening.viewers.length) {
          return { ...existing, screening: null }
        }
        return existing
      })
    })
    setActiveRoomId(room.id)
    setShowScreening(true)
  }

  function leaveScreening() {
    setRooms(previous => previous.map(room => room.id === activeRoomId && room.screening && !room.screening.viewers.length
      ? { ...room, screening: null } : room))
    setShowScreening(false)
    setActiveRoomId(null)
  }

  return <div className="cinema-window-stage">
    {closed && <Button variant="unstyled" size="launcher" className="cinema-launcher" onClick={() => setWindowState('open')}>
      <ClapperboardIcon size={24} aria-hidden="true" />{windowState === 'minimized' ? 'Restore Cinema' : 'Open Cinema'}
    </Button>}
    <Window active={active} title="Cinema" className="cinema-window" hidden={closed} maximized={maximized} minWidth={260} minHeight={340}
      onFocus={() => { if (onFocus) onFocus(); else setWindowState('open') }}
      onMinimize={() => { if (onMinimize) onMinimize(); else setWindowState('minimized') }}
      onMaximize={() => setMaximized(!maximized)} onClose={() => {
        if (onClose) onClose()
        else { leaveScreening(); setWindowState('closed') }
      }}
      titlebarLabel={viewingScreening ? activeRoom.name : 'Cinema'}
      titlebarActions={viewingScreening && <CinemaTitleActions onBack={() => setShowScreening(false)} onInvite={() => setInviteOpen(true)} />}>
      <div className="cinema-app">
        {activeRoom && activeScreening && <div className="cinema-session" hidden={!viewingScreening}>
          <RoomLayout key={activeRoom.id} direction="rail" defaultRosterWidth={224} embedded roomName={activeRoom.name}
            onCallChange={isJoined => {
              if (isJoined) return
              if (onClose) onClose()
              else leaveScreening()
            }}
            screening={{
              participants: [{ id: 'you', name: 'You', initials: 'YO', portrait: participantPortrait('you') },
                ...activeScreening.viewers.map(id => ({ id, name: people[id].name, initials: participantInitials(people[id].name), portrait: participantPortrait(id) }))],
              media: <video className="room-concept-stream" controls autoPlay muted loop playsInline aria-label="Sample screening footage"
                poster="/assets/wallpapers/hillside-light.webp" src="/assets/prototypes/cinema/preview.mp4" />,
            }} />
        </div>}
        <CinemaDirectory hidden={Boolean(viewingScreening)} rooms={rooms} people={people} activeRoomId={activeRoomId}
          onScreening={enterRoom} onReturn={activeRoom ? () => setShowScreening(true) : undefined} />
        {activeRoom && <RoomInviteDialog open={inviteOpen} onOpenChange={setInviteOpen} name={activeRoom.name} code={activeRoom.invite} />}
      </div>
    </Window>
  </div>
}
