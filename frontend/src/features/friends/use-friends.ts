import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { friendsApi } from './friends-api'

export const contactsQuery = queryOptions({
  queryKey: ['friends'],
  queryFn: ({ signal }) => friendsApi.list(signal),
})

export function useFriends(requestIds: string | undefined, active: boolean) {
  const client = useQueryClient()
  const { data: contacts, isError } = useQuery({ ...contactsQuery, enabled: active || requestIds === undefined })
  const previous = useRef(requestIds)
  useEffect(() => {
    if (previous.current !== requestIds) void client.invalidateQueries({ queryKey: contactsQuery.queryKey })
    previous.current = requestIds
  }, [client, requestIds])
  return { contacts, error: isError ? 'Couldn’t load friends.' : '',
    refresh: () => { void client.invalidateQueries({ queryKey: contactsQuery.queryKey }) } }
}
