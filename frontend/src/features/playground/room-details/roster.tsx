import { InviteHeading, RoomActions, RoomMembers, RoomName, type RoomPreview } from './shared'

export function Roster({ room }: { room: RoomPreview }) {
  return <>
    <div className="room-proto-cover room-proto-roster-cover" aria-hidden="true" />
    <header className="room-proto-masthead">
      <RoomName room={room} />
      <RoomActions room={room} />
    </header>
    <section className="room-proto-roster" aria-label="Room members">
      <div className="room-proto-roster-heading">
        <h2>Members <span>{room.memberCount}</span></h2>
        <InviteHeading room={room} />
      </div>
      <RoomMembers />
    </section>
  </>
}
