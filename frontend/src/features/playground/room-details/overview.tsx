import { InviteOptions, RoomActions, RoomMembers, RoomName, type RoomPreview } from './shared'

export function Overview({ room }: { room: RoomPreview }) {
  return <>
    <header className="room-proto-cover room-proto-overview-cover">
      <RoomName room={room} />
      <RoomActions room={room} onCover />
    </header>
    <div className="room-proto-overview">
      <section aria-label="Room members">
        <h2>Members</h2>
        <RoomMembers />
      </section>
      <section className="room-proto-invite-card" aria-label="Room invitation">
        <h2>Invite to this room</h2>
        <InviteOptions room={room} />
      </section>
    </div>
  </>
}
