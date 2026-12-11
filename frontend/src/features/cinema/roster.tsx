import { useState } from 'react'
import { PageNavigation } from '../../components/ui/pagination'
import { formatCount } from './cinema-data'
import { CinemaCardActions, CinemaRoomTitle, RoomActivity, type CinemaHomeProps } from './cinema-room'

const roomsPerPage = 24

export function Roster(props: CinemaHomeProps) {
  return <RosterPages key={props.searchTerm} {...props} />
}

function RosterPages({ rooms, searchTerm, activeRoomId, onScreening, people, loadPeople }: CinemaHomeProps) {
  const [requestedPage, setPage] = useState(1)
  const pageCount = Math.ceil(rooms.length / roomsPerPage)
  const page = Math.min(requestedPage, pageCount)
  const firstRoom = (page - 1) * roomsPerPage
  const orderedRooms = searchTerm ? rooms : [...rooms.filter(room => room.screening), ...rooms.filter(room => !room.screening)]
  const pageRooms = orderedRooms.slice(firstRoom, firstRoom + roomsPerPage)
  const groups = searchTerm ? [{ title: 'Search results', rooms: pageRooms }] : [
    { title: 'Happening now', rooms: pageRooms.filter(room => room.screening) },
    { title: 'Your rooms', rooms: pageRooms.filter(room => !room.screening) },
  ]
  return <div className="cinema-roster">
    <PageNavigation label="Cinema roster pages" page={page} pageCount={pageCount} onPageChange={setPage} />
    {groups.filter(group => group.rooms.length > 0).map(group => <section key={group.title} aria-label={group.title}>
      <h2>{group.title}</h2>
      <ul>
        {group.rooms.map(room => <li key={room.id}>
          <span className="cinema-room-art" data-wallpaper={room.wallpaper} />
          <div className="cinema-card-text">
            <CinemaRoomTitle room={room} activeRoomId={activeRoomId} onScreening={onScreening} />
            {room.screening
              ? room.screening.title && <p>{room.screening.title}</p>
              : <p>{formatCount(room.memberCount ?? room.members.length, 'member', 'members')}</p>}
          </div>
          <RoomActivity room={room} activeRoomId={activeRoomId} faces people={people} />
          <CinemaCardActions room={room} activeRoomId={activeRoomId} people={people} loadPeople={loadPeople}
            onScreening={onScreening} />
        </li>)}
      </ul>
    </section>)}
  </div>
}
