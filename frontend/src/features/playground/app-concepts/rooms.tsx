import { CopyCodeButton } from '../../../shared/ui/copy-code-button'
import { SearchField } from '../../../shared/ui/search-field'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Input } from '@ui-sdk/react/input'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog'
import { AddIcon, AltArrowRightIcon, ClapperboardIcon, LinkIcon, UsersGroupRoundedIcon } from '@solar-icons/react/linear'
import { cinemaSearchKey, type CinemaRoom, type Wallpaper } from '../../cinema/cinema-data'
import { sampleRooms } from '../cinema/cinema-data'
import { Avatar } from './app-concept'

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

export function RoomsConcept({ variant, onScreening }: { variant: 'cards' | 'directory' | 'featured'; onScreening: (room: CinemaRoom) => void }) {
  const [rooms, setRooms] = useState(seed)
  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState(seed[0].id)
  const [dialog, setDialog] = useState<'create' | 'join' | 'details' | null>(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const openingCinema = useRef(false)
  const visible = rooms.filter(room => cinemaSearchKey(room.name).includes(cinemaSearchKey(query)))
  const room = visible.find(room => room.id === selection) ?? visible[0]
  const featured = visible[0]
  const listed = variant === 'featured' ? visible.slice(1) : visible

  function open(mode: typeof dialog) {
    openingCinema.current = false
    setValue('')
    setError('')
    setDialog(mode)
  }

  function choose(selected: Room) {
    setSelection(selected.id)
    if (variant !== 'directory') open('details')
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = value.trim()
    if (!text) return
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
    return <Button key={selected.id} className="rooms-concept-card" data-featured={prominent || undefined}
      aria-pressed={variant === 'directory' ? room && room.id === selected.id : undefined}
      aria-label={'Open ' + selected.name} onClick={() => choose(selected)}>
      <span className="rooms-concept-cover" data-cover={selected.cover} />
      <span className="rooms-concept-card-body"><span>{selected.name}</span><small>{selected.members.length} {selected.members.length === 1 ? 'member' : 'members'}</small></span>
      <AltArrowRightIcon size={15} aria-hidden="true" />
    </Button>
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
        {(cinemaRoom.canStart || cinemaRoom.screening) && <Button className="app-concept-button" data-primary
          onClick={() => { openingCinema.current = dialog === 'details'; setDialog(null); onScreening(cinemaRoom) }}><ClapperboardIcon size={15} aria-hidden="true" />
          {cinemaRoom.screening ? 'Join screening' : 'Start screening'}
        </Button>}
      </div>
      <h3><UsersGroupRoundedIcon size={16} aria-hidden="true" />Members</h3>
      <ul>{selected.members.map(name => <li key={name}><Avatar name={name} portrait={name === 'You' ? 'you' : name.toLowerCase()} />{name}</li>)}</ul>
      <div className="rooms-concept-invite">
        <label>Invite code<Input readOnly value={selected.code} /></label>
        <CopyCodeButton key={selected.code} value={selected.code} />
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  }

  return <section className="rooms-concept" data-variant={variant} aria-label="Rooms directory">
    <header className="app-concept-toolbar shiba-toolbar">
      <SearchField aria-label="Find a room" placeholder="Find a room" value={query} onValueChange={setQuery} />
      <div><Button className="app-concept-button" onClick={() => open('join')}><LinkIcon size={15} aria-hidden="true" />Join by invite</Button>
        <Button className="app-concept-button" data-primary onClick={() => open('create')}><AddIcon size={16} aria-hidden="true" />New room</Button></div>
    </header>
    {visible.length > 0 ? <div className="rooms-concept-browser">
      <div className="rooms-concept-list">
        {variant === 'featured' && card(featured, true)}
        <div className="rooms-concept-entries">{listed.map(entry => card(entry))}</div>
      </div>
      {variant === 'directory' && room && <section className="rooms-concept-inspector" aria-label={room.name}>{details(room)}</section>}
    </div> : <p className="app-concept-empty">No rooms match “{query}”.</p>}
    <Dialog open={dialog !== null} onOpenChange={visible => { if (!visible) setDialog(null) }}>
      <DialogContent className="app-concept-dialog" finalFocus={() =>
        openingCinema.current ? document.querySelector<HTMLElement>('.app-concept-cinema .window-move') : undefined}>
        <DialogTitle>{dialog === 'details' && room ? room.name : dialog === 'create' ? 'Create a room' : 'Join by invite'}</DialogTitle>
        {dialog === 'details' && room ? <>{details(room)}<DialogClose className="app-concept-button">Done</DialogClose></> : <>
          <DialogDescription>{dialog === 'create' ? 'Give people a name to recognize.' : 'Enter a room’s invite code. Try MIDNIGHT in this preview.'}</DialogDescription>
          <form onSubmit={submit}>
            <label>{dialog === 'create' ? 'Room name' : 'Invite code'}
              <Input value={value} onValueChange={setValue} maxLength={100} required /></label>
            {error && <p role="alert">{error}</p>}
            <div className="app-concept-dialog-actions">
              <DialogClose className="app-concept-button">Cancel</DialogClose>
              <Button className="app-concept-button" data-primary type="submit" disabled={!value.trim()}>
                {dialog === 'create' ? 'Create room' : 'Join room'}
              </Button>
            </div>
          </form>
        </>}
      </DialogContent>
    </Dialog>
  </section>
}
