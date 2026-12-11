export type PersonId = string
export type CinemaPerson = { name: string; online?: boolean; portrait?: string }
export type Wallpaper = 'harbor' | 'rain-garden' | 'hillside'
export type Screening = { title: string; viewers: PersonId[]; viewerCount?: number }

export type CinemaRoom = {
  id: string
  name: string
  wallpaper?: Wallpaper
  invite: string
  members: PersonId[]
  memberCount?: number
  presenceUnavailable?: boolean
  canStart: boolean
  screening: Screening | null
}

export { participantInitials } from '../../shared/initials'

const numberFormat = new Intl.NumberFormat('en')
const pluralRules = new Intl.PluralRules('en')

export function formatCount(count: number, singular: string, plural = singular) {
  return numberFormat.format(count) + ' ' + (pluralRules.select(count) === 'one' ? singular : plural)
}

export function cinemaSearchKey(value: string) {
  const decomposed = value.trim().toLowerCase().normalize('NFD')
  return Array.from(decomposed).filter(character => character < '\u0300' || character > '\u036f').join('').replaceAll('đ', 'd')
}

export function callSummary(room: CinemaRoom, activeRoomId: string | null) {
  if (room.id === activeRoomId) return 'You’re in this screening'
  if (room.presenceUnavailable) return 'Screening status unavailable'
  if (room.screening) return formatCount(room.screening.viewerCount ?? room.screening.viewers.length, 'watching')
  return room.canStart ? 'No screening' : 'Waiting for a host'
}

export function presenceGroups(room: CinemaRoom, people: Record<PersonId, CinemaPerson>) {
  const viewers = room.screening ? room.screening.viewers : []
  const viewerIds = new Set(viewers)
  const others = room.members.filter(id => !viewerIds.has(id))
  return [
    { label: 'In screening', members: viewers },
    { label: 'Online', members: others.filter(id => people[id].online) },
    { label: 'Offline', members: others.filter(id => !people[id].online) },
  ]
}
