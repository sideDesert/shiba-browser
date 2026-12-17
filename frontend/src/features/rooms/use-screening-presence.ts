import { useQuery } from '@tanstack/react-query'
import type { LiveRoom } from './live-api'
import { activeCall } from './use-live-room-list'

export function useScreeningPresence(room?: LiveRoom) {
  const { data, isError } = useQuery({
    ...activeCall(room ? room.id : ''), enabled: !!room, refetchInterval: 8000,
  })
  if (!room || isError) return undefined
  if (data !== undefined) return Boolean(data)
  return room.presenceUnavailable ? undefined : (room.screeningViewers ?? 0) > 0
}
