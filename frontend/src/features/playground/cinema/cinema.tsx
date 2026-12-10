import { CopyCodeButton } from '../../../shared/ui/copy-code-button'
import { SearchField } from '../../../shared/ui/search-field'
import { useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Input } from '@ui-sdk/react/input'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog'
import {
  AltArrowLeftIcon, ClapperboardIcon, CopyIcon,
  MagnifierIcon,
} from '@solar-icons/react/linear'
import { Window } from '../../../shared/ui/window'
import { IconTooltipButton } from '../../../shared/ui/icon-tooltip-button'
import { RoomLayout } from '../room-layouts/room-layout'
import { cinemaSearchKey, participantInitials, type CinemaRoom } from '../../cinema/cinema-data'
import { participantPortrait, people } from './cinema-data'
import { Highlights } from '../../cinema/highlights'
import { Roster } from '../../cinema/roster'
import '../../cinema/cinema.css'
import './cinema-preview.css'

export function Cinema({ initialRooms, initialRoomId = null, active = true, onFocus, onClose, onMinimize }: {
  initialRooms: CinemaRoom[]
  initialRoomId?: string | null
  active?: boolean
  onFocus?: () => void
  onClose?: () => void
  onMinimize?: () => void
}) {
  const [rooms, setRooms] = useState(() => initialRooms.map(room => room.id === initialRoomId && !room.screening
    ? { ...room, screening: { title: 'Room screening', viewers: [] } } : room))
  const [query, setQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [activeRoomId, setActiveRoomId] = useState(initialRoomId)
  const [showScreening, setShowScreening] = useState(Boolean(initialRoomId))
  const [windowState, setWindowState] = useState<'open' | 'minimized' | 'closed'>('open')
  const [maximized, setMaximized] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)

  const searchTerm = cinemaSearchKey(query)
  const Home = searchFocused || searchTerm ? Roster : Highlights
  const visibleRooms = searchTerm ? rooms.filter(room => cinemaSearchKey(room.name).includes(searchTerm)) : rooms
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
    {closed && <Button className="cinema-launcher" onClick={() => setWindowState('open')}>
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
      titlebarActions={viewingScreening && <>
        <IconTooltipButton className="shiba-button shiba-icon-button" aria-label="Back to Cinema" tooltipSide="bottom"
          onClick={() => setShowScreening(false)}><AltArrowLeftIcon size={14} /></IconTooltipButton>
        <IconTooltipButton className="shiba-button shiba-icon-button" aria-label="Invite" tooltipSide="bottom"
          onClick={() => setInviteOpen(true)}><CopyIcon size={13} /></IconTooltipButton>
      </>}>
      <div className="cinema-app" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setSearchFocused(false)
      }}>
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
        {!viewingScreening && <>
              <header className="cinema-toolbar shiba-toolbar">
                {rooms.length > 0 ? <>
                  <SearchField className="cinema-search" value={query} aria-label="Search your rooms"
                      placeholder="Search your rooms" onFocus={() => setSearchFocused(true)} onValueChange={setQuery} />
                  <div className="cinema-toolbar-actions">
                    {activeRoom && <Button className="shiba-button" data-variant="primary" onClick={() => setShowScreening(true)}>Return to screening</Button>}
                  </div>
                </> : <h1>Cinema</h1>}
              </header>
              {rooms.length === 0
                ? <section className="cinema-empty" aria-labelledby="cinema-empty-title">
                    <div className="cinema-room-art" data-wallpaper="rain-garden" />
                    <h2 id="cinema-empty-title">No rooms yet</h2>
                    <p>Create or join a room to watch together.</p>
                  </section>
                : <div className="cinema-directory">
                    <div className="cinema-directory-main">
                      {visibleRooms.length
                        ? <Home rooms={visibleRooms} searchTerm={searchTerm} people={people}
                            activeRoomId={activeRoomId} onScreening={enterRoom} />
                        : <section className="cinema-no-results" aria-label="No matching rooms">
                            <MagnifierIcon size={24} aria-hidden="true" /><h2>No matching rooms</h2>
                            <p>Try another room name.</p><Button className="shiba-button" onClick={() => setQuery('')}>Clear search</Button>
                          </section>}
                    </div>
                  </div>}
            </>}
        <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
          <DialogContent className="cinema-dialog">
            {activeRoom && <>
              <DialogTitle>Invite to {activeRoom.name}</DialogTitle>
              <DialogDescription>Share this room code with someone you want to watch with.</DialogDescription>
              <Input aria-label="Screening invite code" value={activeRoom.invite} readOnly />
              <div className="cinema-dialog-actions">
                <DialogClose className="shiba-button">Done</DialogClose>
                <CopyCodeButton key={activeRoom.invite} value={activeRoom.invite} />
              </div>
            </>}
          </DialogContent>
        </Dialog>
      </div>
    </Window>
  </div>
}
