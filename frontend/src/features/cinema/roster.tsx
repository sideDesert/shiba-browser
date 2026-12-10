import { useState } from 'react'
import { Pagination, PaginationItem, PaginationList, PaginationNext, PaginationPrevious } from '@ui-sdk/react/pagination'
import { formatCount } from './cinema-data'
import { PeopleAction, RoomActivity, ScreeningAction, type CinemaHomeProps } from './cinema-room'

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
    {pageCount > 1 && <Pagination className="cinema-roster-pagination" aria-label="Cinema roster pages"
      pageCount={pageCount} page={page} onPageChange={setPage}>
      <PaginationList>
        <PaginationItem><PaginationPrevious className="cinema-button"><span>Previous</span></PaginationPrevious></PaginationItem>
        <PaginationItem aria-live="polite">Page {page} of {pageCount}</PaginationItem>
        <PaginationItem><PaginationNext className="cinema-button"><span>Next</span></PaginationNext></PaginationItem>
      </PaginationList>
    </Pagination>}
    {groups.filter(group => group.rooms.length > 0).map(group => <section key={group.title} aria-label={group.title}>
      <h2>{group.title}</h2>
      <ul>
        {group.rooms.map(room => <li key={room.id}>
          <span className="cinema-room-art" data-wallpaper={room.wallpaper} />
          <div className="cinema-card-text">
            <h3>{room.name}</h3>
            {room.screening
              ? room.screening.title && <p>{room.screening.title}</p>
              : <p>{formatCount(room.memberCount ?? room.members.length, 'member', 'members')}</p>}
          </div>
          <RoomActivity room={room} activeRoomId={activeRoomId} faces people={people} />
          <div className="cinema-card-actions">
            <PeopleAction people={people} loadPeople={loadPeople} room={room} activeRoomId={activeRoomId} />
            <ScreeningAction room={room} activeRoomId={activeRoomId} onScreening={onScreening} />
          </div>
        </li>)}
      </ul>
    </section>)}
  </div>
}
