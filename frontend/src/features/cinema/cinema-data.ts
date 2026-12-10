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
  canStart: boolean
  screening: Screening | null
}

const wordSegmenter = new Intl.Segmenter('en', { granularity: 'word' })
const graphemeSegmenter = new Intl.Segmenter('en')

export function participantInitials(name: string) {
  const words = Array.from(wordSegmenter.segment(name)).filter(word => word.isWordLike)
  const letters = words.length > 1
    ? words.slice(0, 2).map(word => Array.from(graphemeSegmenter.segment(word.segment))[0].segment)
    : Array.from(graphemeSegmenter.segment(words.length ? words[0].segment : name), letter => letter.segment).slice(0, 2)
  return letters.join('').toLocaleUpperCase() || '?'
}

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
