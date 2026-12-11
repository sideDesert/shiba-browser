import { Feedback } from '../../components/ui/feedback'
import { PersonIdentity } from '../../components/ui/person-row'
import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/button'
import { InfoPopover } from '../../components/ui/popover'
import { PlayIcon, UsersGroupRoundedIcon } from '@solar-icons/react/linear'
import { Avatar } from '../../components/ui/avatar'
import { callSummary, presenceGroups, type CinemaPerson, type CinemaRoom, type PersonId } from './cinema-data'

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

function ScreeningAction({ room, activeRoomId, prominent, onScreening }: {
  room: CinemaRoom
  activeRoomId: string | null
  prominent?: boolean
  onScreening: CinemaHomeProps['onScreening']
}) {
  if (room.id !== activeRoomId && !room.screening && (!room.canStart || room.presenceUnavailable)) return null
  const action = room.id === activeRoomId ? 'Return' : room.screening ? 'Join' : 'Start'
  return <Button variant={prominent ? 'primary' : undefined}
    aria-label={action + ' screening in ' + room.name} onClick={() => onScreening(room)}>
    {prominent && <PlayIcon size={14} aria-hidden="true" />}<span>{action}{prominent ? ' screening' : ''}</span>
  </Button>
}

function PeopleAction({ room, activeRoomId, people, loadPeople, onArtwork }: {
  onArtwork?: boolean
  room: CinemaRoom
} & Pick<CinemaHomeProps, 'activeRoomId'> & PeopleSource) {
  const label = 'People in ' + room.name
  const [open, setOpen] = useState(false)
  return <InfoPopover onArtwork={onArtwork} open={open} onOpenChange={setOpen} label={label} title={room.name} icon={<UsersGroupRoundedIcon size={16} aria-hidden="true" />}>
    <PeopleList room={room} activeRoomId={activeRoomId} people={people} loadPeople={loadPeople} />
  </InfoPopover>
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
    {error && <Feedback tone="error" onRetry={() => { setError(false); setAttempt(attempt + 1) }}>Couldn’t load people.</Feedback>}
    {!groups && !error && <Feedback>Loading people…</Feedback>}
    {groups && groups.map(group => {
      const isCurrent = Boolean(people) && group.label === 'In screening' && room.id === activeRoomId
      if (!group.members.length && !isCurrent) return null
      return <section key={group.label} aria-label={group.label}>
        <h3>{group.label} <span>{(group.members.length + Number(isCurrent)).toLocaleString('en')}</span></h3>
        <ul data-offline={group.label === 'Offline' || undefined}>
          {isCurrent && <li><PersonIdentity person={{ name: 'You' }} avatarSize="small" /></li>}
          {group.members.map(person => <li key={person.id}><PersonIdentity person={person} avatarSize="small" /></li>)}
        </ul>
      </section>
    })}
    {people && !room.members.length && room.id !== activeRoomId && <p className="cinema-muted">You’re the only member.</p>}
  </div>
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
          {viewers.slice(0, 3).map(id => <Avatar key={id} size="small" name={people[id].name} src={people[id].portrait} />)}
        </span>
      : room.screening && <i aria-hidden="true" />}
    {callSummary(room, activeRoomId)}
  </span>
}

export function CinemaCardActions({ room, activeRoomId, people, loadPeople, prominent, onScreening }: {
  room: CinemaRoom
  prominent?: boolean
} & Pick<CinemaHomeProps, 'activeRoomId' | 'people' | 'loadPeople' | 'onScreening'>) {
  return <div className="cinema-card-actions">
    <PeopleAction onArtwork={prominent} room={room} activeRoomId={activeRoomId} people={people} loadPeople={loadPeople} />
    <ScreeningAction room={room} activeRoomId={activeRoomId} prominent={prominent} onScreening={onScreening} />
  </div>
}
