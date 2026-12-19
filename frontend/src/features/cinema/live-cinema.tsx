import { useQuery } from '@tanstack/react-query'
import { activeCall, useLiveRoomList } from '../rooms/use-live-room-list'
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

export function LiveCinema({ visible, refresh: refreshEnabled, onScreening, returnRoomId, returnToScreening, openRooms }: {
  visible: boolean
  refresh: boolean
  onScreening: (roomId: string, action: ScreeningAction) => void
  openRooms: () => void
  returnRoomId?: string
  returnToScreening: () => void
}) {
  const { rooms, failed, reload } = useLiveRoomList(visible && refreshEnabled)

  const target = rooms && rooms.find(room => room.id === returnRoomId)
  const candidate = visible && refreshEnabled && !failed && target && !target.presenceUnavailable && target.screeningViewers
  const call = useQuery({ ...activeCall(candidate ? target.id : ''), enabled: Boolean(candidate) })
  const canReturn = candidate && call.isFetchedAfterMount && call.isSuccess && call.data

  return <CinemaDirectory hidden={!visible} rooms={rooms && rooms.map(directoryRoom)} loadError={failed} retry={reload}
    activeRoomId={null} loadPeople={liveApi.cinemaPeople} onReturn={canReturn ? returnToScreening : undefined} onOpenRooms={openRooms}
    onScreening={room => onScreening(room.id, room.screening ? 'join' : 'start')} />
}
