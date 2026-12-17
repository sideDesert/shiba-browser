import { previewPortrait } from '../portrait'
import type { CinemaPerson, CinemaRoom, PersonId } from '../../cinema/cinema-data'

export type PreviewRoom = CinemaRoom & { invite: string }

const demoPeople: Record<PersonId, CinemaPerson> = {
  maya: { name: 'Maya', online: true },
  jordan: { name: 'Jordan', online: true },
  leena: { name: 'Leena', online: true },
  elliot: { name: 'Elliot', online: false },
  nina: { name: 'Nina', online: true },
  sam: { name: 'Sam', online: true },
  imani: { name: 'Imani', online: true },
  theo: { name: 'Theo', online: false },
}

const highVolumeViewers = Array.from({ length: 1280 }, (_, index) => 'festival-attendee-' + (index + 1))
const givenNames = ['Ari', 'Samira', 'Jo', 'Đặng', 'Marta', 'Hiro', 'Nina', 'Imani', 'Seán', 'Lina', 'Theo', 'Fatima', 'Jules', 'Alex', 'Maya', 'Leena']
const familyNames = ['Chen', 'Martin', 'Khan', 'Santos', 'Okafor', 'Roy', 'Park', 'García', 'Davis', 'Nguyễn', 'O’Neill', 'Patel', 'Ibrahim', 'Sato', 'Wilson', 'Laurent']
const festivalPeople = Object.fromEntries(highVolumeViewers.map((id, index) => {
  const familyName = familyNames[Math.floor(index / givenNames.length) % familyNames.length]
  const secondFamilyName = familyNames[Math.floor(index / (givenNames.length * familyNames.length)) + 7]
  return [id, { name: givenNames[index % givenNames.length] + ' ' + familyName + ' ' + secondFamilyName, online: true }]
}))

export const people: Record<PersonId, CinemaPerson> = {
  ...Object.fromEntries(Object.entries(demoPeople).map(([id, person]) => [
    id, { ...person, portrait: previewPortrait(id) },
  ])),
  ...festivalPeople,
  aleksandra: { name: 'Aleksandra Maria Wiśniewska-Oberhauser Kowalczyk de la Cruz', online: true },
  rania: { name: 'نور الهدى عبد الرحمن', online: true, portrait: previewPortrait('archived-avatar') },
  jo: { name: 'J', online: true, portrait: previewPortrait('jordan') },
  priya: { name: '👩🏽‍💻 Priya', online: true, portrait: previewPortrait('leena') },
  dang: { name: 'Đặng Thị Ngọc Hân', online: true, portrait: previewPortrait('nina') },
  wang: { name: '王秀英', online: false },
}

export const sampleRooms: PreviewRoom[] = [
  {
    id: 'film-club', name: 'Film Club', wallpaper: 'harbor', invite: 'FILM-CLUB',
    members: ['maya', 'jordan', 'leena', 'nina', 'elliot', 'theo'], canStart: true,
    screening: { title: 'An evening of short films', viewers: ['maya', 'jordan', 'leena'] },
  },
  {
    id: 'after-hours', name: 'After Hours', wallpaper: 'rain-garden', invite: 'AFTER-HOURS',
    members: ['imani', 'sam', 'nina', 'theo'], canStart: true,
    screening: { title: 'Late-night animation', viewers: ['imani', 'sam'] },
  },
  {
    id: 'animation', name: 'Animation Club', wallpaper: 'hillside', invite: 'ANIMATION-CLUB',
    members: ['maya', 'nina', 'elliot', 'theo'], canStart: true, screening: null,
  },
  {
    id: 'sunday', name: 'Sunday Screen', wallpaper: 'rain-garden', invite: 'SUNDAY-SCREEN',
    members: ['jordan', 'imani', 'theo'], canStart: false, screening: null,
  },
]

export const worstCaseRooms: PreviewRoom[] = [
  {
    id: 'archives', name: 'International Film Restoration Archive IntlFilmHeritageRetrospectiveCinema1964RestoredEditionClub UK',
    wallpaper: 'harbor', invite: 'INTL-FILM-ARCHIVE-24', members: ['aleksandra', 'rania', 'priya', 'dang', 'wang', ...highVolumeViewers],
    canStart: true, screening: { title: 'An evening of newly restored silent cinema, programme notes and conversation with the archivists', viewers: ['aleksandra', 'rania', 'priya', 'dang', ...highVolumeViewers] },
  },
  {
    id: 'club-sean', name: 'Seán’s festival: <3 & film', invite: 'SEANS-FESTIVAL', members: ['jo'],
    canStart: true, screening: { title: '', viewers: ['jo'] },
  },
  { id: 'club-j', name: 'J', wallpaper: 'hillside', invite: 'SCREEN-J', members: ['wang'], canStart: true, screening: null },
  { id: 'sunday-east', name: 'Sunday Screen', wallpaper: 'rain-garden', invite: 'SUNDAY-EAST', members: ['rania', 'dang'], canStart: false, screening: null },
  { id: 'sunday-west', name: 'Sunday Screen', wallpaper: 'harbor', invite: 'SUNDAY-WEST', members: [], canStart: false, screening: null },
  { id: 'taipei', name: '臺北週末電影放映會與動畫創作者交流小組', wallpaper: 'hillside', invite: 'TAIPEI-FILM', members: ['wang', 'priya'], canStart: true, screening: null },
]

const festivalTracks = ['Documentary', 'Animation', 'Restoration', 'Experimental', 'Short Film', 'World Cinema', 'Student Film', 'Sound Design', 'Late Night', 'Matinee']
const venues = ['Riverside', 'Town Hall', 'Arts Centre', 'North Library', 'University', 'Old Cinema', 'Festival Hall', 'Southbank', 'Museum', 'Studio']
const sessions = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Morning', 'Afternoon', 'Evening']

export const largeCinemaLibrary = [
  sampleRooms[0],
  ...festivalTracks.flatMap((track, trackIndex) => venues.flatMap((venue, venueIndex) => sessions.map((session, sessionIndex): PreviewRoom => {
    const id = trackIndex * venues.length * sessions.length + venueIndex * sessions.length + sessionIndex
    return {
      id: 'festival-room-' + id, name: track + ' · ' + venue + ' · ' + session, invite: 'FESTIVAL-' + id,
      members: ['maya', 'leena', 'elliot'], canStart: true, screening: null,
    }
  }))),
]

export function participantPortrait(id: PersonId) {
  return id === 'you' ? previewPortrait('you') : people[id].portrait
}

