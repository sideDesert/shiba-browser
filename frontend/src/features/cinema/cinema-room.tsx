import { useEffect, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import { PlayIcon, UsersGroupRoundedIcon } from '@solar-icons/react/linear'
import { callSummary, participantInitials, presenceGroups, type CinemaPerson, type CinemaRoom, type PersonId } from './cinema-data'

type PeopleGroup = { label: string; members: Array<CinemaPerson & { id: string }> }

type PeopleSource = {
  people?: Record<PersonId, CinemaPerson>
  loadPeople?: (id: string, signal: AbortSignal) => Promise<PeopleGroup[]>
}

export type CinemaHomeProps = PeopleSource & {
  rooms: CinemaRoom[]
  searchTerm: string
  activeRoomId: string | null
  onScreening: (room: CinemaRoom) => void
}

export function ScreeningAction({ room, activeRoomId, prominent, onScreening }: {
  room: CinemaRoom
  activeRoomId: string | null
  prominent?: boolean
  onScreening: CinemaHomeProps['onScreening']
}) {
  const action = room.id === activeRoomId ? 'Return' : room.screening ? 'Join' : 'Start'
  return <Button className="shiba-button" data-variant={prominent ? 'primary' : undefined}
    aria-label={action + ' screening in ' + room.name} onClick={() => onScreening(room)}
    disabled={!room.screening && !room.canStart}>
    {prominent && <PlayIcon size={14} aria-hidden="true" />}<span>{action}{prominent ? ' screening' : ''}</span>
  </Button>
}

export function PeopleAction({ room, activeRoomId, people, loadPeople }: {
  room: CinemaRoom
} & Pick<CinemaHomeProps, 'activeRoomId'> & PeopleSource) {
  const label = 'People in ' + room.name
  const [open, setOpen] = useState(false)
  return <Popover open={open} onOpenChange={setOpen}>
    <Tooltip delay={450} type="label">
      <TooltipTrigger className="shiba-button shiba-icon-button" aria-label={label} render={<PopoverTrigger />}>
        <UsersGroupRoundedIcon size={16} aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent className="playground-icon-tooltip">{label}</TooltipContent>
    </Tooltip>
    <PopoverContent className="cinema-people" side="top" align="end" sideOffset={6} collisionPadding={10}>
      <header>
        <PopoverTitle>{room.name}</PopoverTitle>
      </header>
      {open && <PeopleList room={room} activeRoomId={activeRoomId} people={people} loadPeople={loadPeople} />}
    </PopoverContent>
  </Popover>
}

function PeopleList({ room, activeRoomId, people, loadPeople }: {
  room: CinemaRoom
  activeRoomId: string | null
} & PeopleSource) {
  const [liveGroups, setLiveGroups] = useState<PeopleGroup[]>()
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!loadPeople) return
    const request = new AbortController()
    loadPeople(room.id, request.signal).then(groups => {
      if (!request.signal.aborted) setLiveGroups(groups)
    }).catch(() => {
      if (!request.signal.aborted) setError(true)
    })
    return () => request.abort()
  }, [loadPeople, room.id, attempt])

  const groups = people ? presenceGroups(room, people).map(group => ({
    label: group.label,
    members: group.members.map(id => ({ id, ...people[id] })),
  })) : liveGroups
  return <div className="cinema-people-list">
    {error && <><p role="alert">Couldn’t load people.</p><Button className="shiba-button"
      onClick={() => { setError(false); setAttempt(attempt + 1) }}>Retry</Button></>}
    {!groups && !error && <p role="status">Loading people…</p>}
    {groups && groups.map(group => {
      const isCurrent = Boolean(people) && group.label === 'In screening' && room.id === activeRoomId
      if (!group.members.length && !isCurrent) return null
      return <section key={group.label} aria-label={group.label}>
        <h3>{group.label} <span>{(group.members.length + Number(isCurrent)).toLocaleString('en')}</span></h3>
        <ul data-offline={group.label === 'Offline' || undefined}>
          {isCurrent && <li><Portrait person={{ name: 'You', online: true }} />You</li>}
          {group.members.map(person => <li key={person.id}><Portrait person={person} /><span dir="auto">{person.name}</span></li>)}
        </ul>
      </section>
    })}
    {people && !room.members.length && room.id !== activeRoomId && <p className="cinema-muted">You’re the only member.</p>}
  </div>
}

function Portrait({ person }: { person: CinemaPerson }) {
  const [failedPortrait, setFailedPortrait] = useState<string>()
  const portrait = person.portrait
  return portrait && portrait !== failedPortrait
    ? <img className="cinema-portrait" src={portrait} alt="" loading="lazy" onError={() => setFailedPortrait(portrait)} />
    : <span className="cinema-portrait" aria-hidden="true">{participantInitials(person.name)}</span>
}

export function RoomActivity({ room, activeRoomId, faces = false, people }: {
  room: CinemaRoom
  activeRoomId: string | null
  faces?: boolean
  people?: PeopleSource['people']
}) {
  const viewers = room.screening ? room.screening.viewers : []
  return <span className="cinema-room-activity" data-live={Boolean(room.screening) || undefined}>
    {faces && people && viewers.length > 0
      ? <span className="cinema-viewer-faces" aria-hidden="true">
          {viewers.slice(0, 3).map(id => <Portrait key={id} person={people[id]} />)}
        </span>
      : room.screening && <i aria-hidden="true" />}
    {callSummary(room, activeRoomId)}
  </span>
}
