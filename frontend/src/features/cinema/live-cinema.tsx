import { useLiveRoomList } from '../rooms/use-live-room-list'
import { CinemaDirectory } from './cinema-directory'
import { liveApi, type LiveRoom } from '../rooms/live-api'
import type { CinemaRoom } from './cinema-data'
import { roomCover } from '../rooms/room-cover'
import type { ScreeningAction } from '../rooms/screening-intent'

function directoryRoom(room: LiveRoom): CinemaRoom {
  return {
    id: room.id,
    name: room.name,
    members: [],
    memberCount: room.memberCount,
    presenceUnavailable: room.presenceUnavailable,
    canStart: room.role !== 'member',
    wallpaper: roomCover(room.id),
    screening: room.screeningViewers === undefined ? null : { title: '', viewers: [], viewerCount: room.screeningViewers },
  }
}

export function LiveCinema({ visible, refresh: refreshEnabled, onScreening, returnToScreening, openRooms }: {
  visible: boolean
  refresh: boolean
  onScreening: (roomId: string, action: ScreeningAction) => void
  openRooms: () => void
  returnToScreening?: () => void
}) {
  const { rooms, failed, reload } = useLiveRoomList(visible && refreshEnabled)

  return <CinemaDirectory hidden={!visible} rooms={rooms && rooms.map(directoryRoom)} loadError={failed} retry={reload}
    activeRoomId={null} loadPeople={liveApi.cinemaPeople} onReturn={returnToScreening} onOpenRooms={openRooms}
    onScreening={room => onScreening(room.id, room.screening ? 'join' : 'start')} />
}
