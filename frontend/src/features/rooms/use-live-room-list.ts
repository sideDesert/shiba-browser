import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { liveApi, type LiveRoom } from './live-api'

export const roomList = queryOptions({
  queryKey: ['rooms'], gcTime: Infinity,
  queryFn: ({ signal }) => liveApi.listRooms(signal),
})

export function roomMembers(id: string) {
  return queryOptions({
    queryKey: ['room', id, 'members'],
    queryFn: ({ signal }) => liveApi.roomMembers(id, signal),
  })
}

export function activeCall(id: string) {
  return queryOptions({
    queryKey: ['room', id, 'call'],
    queryFn: ({ signal }) => liveApi.activeCall(id, signal),
  })
}

export function useLiveRoomList(enabled: boolean, poll = true) {
  const client = useQueryClient()
  const { data: rooms, isError, refetch } = useQuery({
    ...roomList, enabled, refetchInterval: poll ? 12000 : false,
  })
  function setRooms(update: (rooms?: LiveRoom[]) => LiveRoom[] | undefined) {
    client.setQueryData(roomList.queryKey, update)
  }
  return { rooms, setRooms, failed: isError, reload: () => void refetch() }
}
