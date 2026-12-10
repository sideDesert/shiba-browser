import { PeopleAction, RoomActivity, ScreeningAction, type CinemaHomeProps } from './cinema-room'
import type { CinemaRoom } from './cinema-data'

function HighlightCard({ room, prominent, activeRoomId, onScreening, people, loadPeople }: {
  room: CinemaRoom
  prominent?: boolean
} & Pick<CinemaHomeProps, 'activeRoomId' | 'onScreening' | 'people' | 'loadPeople'>) {
  return <article className="cinema-highlight-card" data-featured={prominent || undefined} aria-label={room.name}>
    <div className="cinema-room-art" data-wallpaper={room.wallpaper} />
    <div className="cinema-highlight-content">
      <div className="cinema-card-text">
        <h3>{room.name}</h3>
        {prominent && room.screening && <p>{room.screening.title}</p>}
        <RoomActivity room={room} activeRoomId={activeRoomId} faces={Boolean(room.screening)} people={people} />
      </div>
      <div className="cinema-card-actions">
        <PeopleAction people={people} loadPeople={loadPeople} room={room} activeRoomId={activeRoomId} />
        <ScreeningAction room={room} activeRoomId={activeRoomId} prominent={prominent} onScreening={onScreening} />
      </div>
    </div>
  </article>
}

export function Highlights({ rooms, ...actions }: CinemaHomeProps) {
  const live = rooms.filter(room => room.screening)
  const idle = rooms.filter(room => !room.screening)
  return <div className="cinema-home-highlights">
    {live.length > 0 && <section aria-label="Happening now">
      <h2>Happening now</h2>
      <div className="cinema-live-grid" data-single={live.length === 1 || undefined}>
        {live.map((room, index) => <HighlightCard key={room.id} room={room} prominent={index === 0} {...actions} />)}
      </div>
    </section>}
    {idle.length > 0 && <section aria-label="Your rooms">
      <h2>Your rooms</h2>
      <div className="cinema-card-grid">{idle.map(room => <HighlightCard key={room.id} room={room} {...actions} />)}</div>
    </section>}
  </div>
}
