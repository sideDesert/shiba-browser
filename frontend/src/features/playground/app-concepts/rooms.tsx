import { WindowContent } from '../../../components/ui/window'
import { Feedback } from '../../../components/ui/feedback'
import { ScreeningButton } from '../../rooms/screening-button'
import { RoomCard, RoomDirectoryToolbar } from '../../rooms/room-directory'
import { Dialog, DialogClose, DialogHeading } from '../../../components/ui/dialog'
import { RoomEntryForm } from '../../rooms/room-dialogs'
import { InviteCodeField } from '../../../components/ui/invite-code-field'
import { MemberList } from '../../../components/ui/person-row'
import { useRef, useState } from 'react'
import { UsersGroupRoundedIcon } from '@solar-icons/react/linear'
import { cinemaSearchKey, formatCount, type Wallpaper } from '../../cinema/cinema-data'
import { sampleRooms, type PreviewRoom } from '../cinema/cinema-data'
import { previewPortrait } from '../portrait'

type Room = {
  id: string; name: string; description: string; cover: Wallpaper; members: string[]; code: string; owned?: boolean
}

const seed: Room[] = [
  { id: 'film-club', name: 'Film Club', description: 'Short films, long conversations.', cover: 'harbor', members: ['Maya', 'Jordan', 'Leena', 'Nina'], code: 'FILM-CLUB', owned: true },
  { id: 'animation', name: 'Animation Club', description: 'A place for hand-drawn worlds and work in progress.', cover: 'hillside', members: ['Maya', 'Nina', 'Theo'], code: 'ANIMATION-CLUB', owned: true },
  { id: 'after-hours', name: 'After Hours', description: 'For the films we only think to put on after midnight.', cover: 'rain-garden', members: ['Jordan', 'Leena'], code: 'AFTER-HOURS', owned: true },
  { id: 'sunday', name: 'Sunday Screen', description: 'One film and an unhurried Sunday afternoon.', cover: 'harbor', members: ['Nina', 'Elliot'], code: 'SUNDAY-SCREEN' },
]
const guestRoom: Room = { id: 'midnight', name: 'Midnight Shorts', description: 'Short films from the festival circuit.', cover: 'rain-garden', members: ['Maya', 'Elliot'], code: 'MIDNIGHT' }

export function RoomsConcept({ variant, onScreening }: { variant: 'cards' | 'directory' | 'featured'; onScreening: (room: PreviewRoom) => void }) {
  const [rooms, setRooms] = useState(seed)
  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState(seed[0].id)
  const [dialog, setDialog] = useState<'create' | 'join' | 'details' | null>(null)
  const [error, setError] = useState('')
  const openingCinema = useRef(false)
  const visible = rooms.filter(room => cinemaSearchKey(room.name).includes(cinemaSearchKey(query)))
  const room = visible.find(room => room.id === selection) ?? visible[0]
  const featured = visible[0]
  const listed = variant === 'featured' ? visible.slice(1) : visible

  function open(mode: typeof dialog) {
    openingCinema.current = false
    setError('')
    setDialog(mode)
  }

  function choose(selected: Room) {
    setSelection(selected.id)
    if (variant !== 'directory') open('details')
  }

  function submit(text: string) {
    const next: Room | undefined = dialog === 'create'
      ? { id: crypto.randomUUID(), name: text, cover: 'hillside', description: '', members: ['You'], code: crypto.randomUUID().slice(0, 8), owned: true }
      : [...rooms, guestRoom].find(room => room.code.toUpperCase() === text.toUpperCase())
    if (!next) { setError('That invite code couldn’t be found.'); return }
    if (!rooms.some(room => room.id === next.id)) setRooms(previous => [...previous, next])
    setQuery('')
    setSelection(next.id)
    open('details')
  }

  function card(selected: Room, prominent = false) {
    return <RoomCard key={selected.id} name={selected.name} cover={selected.cover} featured={prominent}
      selected={variant === 'directory' ? room && room.id === selected.id : undefined}
      description={formatCount(selected.members.length, 'member', 'members')} onOpen={() => choose(selected)} />
  }

  function details(selected: Room) {
    const cinemaRoom = sampleRooms.find(room => room.id === selected.id) ?? {
      id: selected.id, name: selected.name, invite: selected.code, wallpaper: selected.cover, members: [],
      canStart: Boolean(selected.owned), screening: null,
    }
    return <div className="rooms-concept-details">
      <div className="rooms-concept-cover" data-cover={selected.cover} />
      {dialog !== 'details' && <h2>{selected.name}</h2>}
      {selected.description && <p>{selected.description}</p>}
      <div className="rooms-concept-screening">
        <span className="rooms-concept-access">{selected.owned ? 'You manage this room' : 'Room member'}</span>
        <ScreeningButton live={Boolean(cinemaRoom.screening)} canStart={cinemaRoom.canStart} variant="primary"
          onClick={() => { openingCinema.current = dialog === 'details'; setDialog(null); onScreening(cinemaRoom) }} />
      </div>
      <h3><UsersGroupRoundedIcon size={16} aria-hidden="true" />Members</h3>
      <MemberList avatarSize="small" members={selected.members.map(name => ({ id: name, name, portrait: previewPortrait(name.toLowerCase()) }))} />
      <InviteCodeField code={selected.code} />
      {error && <Feedback tone="error">{error}</Feedback>}
    </div>
  }

  return <section className="rooms-concept" data-variant={variant} aria-label="Rooms directory">
    <RoomDirectoryToolbar query={query} onSearch={setQuery} onJoin={() => open('join')} onCreate={() => open('create')} />
    {visible.length > 0 ? <div className="rooms-concept-browser">
      <WindowContent className="rooms-concept-list">
        {variant === 'featured' && card(featured, true)}
        <div className="rooms-concept-entries">{listed.map(entry => card(entry))}</div>
      </WindowContent>
      {variant === 'directory' && room && <WindowContent role="region" className="rooms-concept-inspector" aria-label={room.name}>{details(room)}</WindowContent>}
    </div> : <p className="app-concept-empty">No rooms match “{query}”.</p>}
    <Dialog open={dialog !== null} onOpenChange={visible => { if (!visible) setDialog(null) }}
      finalFocus={() => openingCinema.current ? document.querySelector<HTMLElement>('.app-concept-cinema .window-move') : undefined}>
      {dialog === 'details' && room && <>
        <DialogHeading title={room.name} />
        {details(room)}
        <DialogClose>Done</DialogClose>
      </>}
      {(dialog === 'create' || dialog === 'join') && <RoomEntryForm key={dialog} mode={dialog} error={error} onSubmit={submit}
        maxLength={100} description={dialog === 'create' ? 'Give people a name to recognize.' : 'Enter a room’s invite code. Try MIDNIGHT in this preview.'} />}
    </Dialog>
  </section>
}
