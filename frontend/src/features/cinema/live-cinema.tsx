import { useEffect, useState } from 'react'
import { CinemaDirectory } from './cinema-directory'
import { liveApi, type LiveRoom } from '../rooms/live-api'
import { type CinemaRoom, type Wallpaper } from './cinema-data'
import type { ScreeningAction } from '../rooms/screening-intent'

const artwork: Wallpaper[] = ['harbor', 'hillside', 'rain-garden']

function directoryRoom(room: LiveRoom): CinemaRoom {
  const artworkIndex = Array.from(room.id).reduce((sum, character) => sum + character.charCodeAt(0), 0) % artwork.length
  return {
    id: room.id,
    name: room.name,
    invite: room.inviteCode,
    members: [],
    memberCount: room.memberCount,
    presenceUnavailable: room.presenceUnavailable,
    canStart: room.role !== 'member',
    wallpaper: artwork[artworkIndex],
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
  const [rooms, setRooms] = useState<LiveRoom[]>()
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!visible || !refreshEnabled) return
    const request = new AbortController()
    let refreshing = false
    async function refresh() {
      if (refreshing) return
      refreshing = true
      try {
        const result = await liveApi.listRooms(request.signal)
        if (!request.signal.aborted) { setRooms(result); setLoadError(false) }
      } catch {
        if (!request.signal.aborted) setLoadError(true)
      } finally { refreshing = false }
    }
    void refresh()
    const interval = window.setInterval(() => { if (!document.hidden) void refresh() }, 12000)
    return () => { request.abort(); window.clearInterval(interval) }
  }, [visible, refreshEnabled, attempt])

  return <CinemaDirectory hidden={!visible} rooms={rooms && rooms.map(directoryRoom)} loadError={loadError} retry={() => { setLoadError(false); setAttempt(n => n + 1) }}
    activeRoomId={null} loadPeople={liveApi.cinemaPeople} onReturn={returnToScreening} onOpenRooms={openRooms}
    onScreening={room => onScreening(room.id, room.screening ? 'join' : 'start')} />
}
