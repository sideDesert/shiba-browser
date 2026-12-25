import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { friendsApi } from './friends-api'
import { indexRelationships } from './relationships'
import type { Contacts } from './friends-schema'

function directory(contacts: Contacts) {
  return { ...contacts, relationships: indexRelationships(contacts) }
}

export const contactsQuery = queryOptions({
  queryKey: ['friends'],
  queryFn: ({ signal }) => friendsApi.list(signal),
})

export function useFriends(requestIds: string | undefined, active: boolean) {
  const client = useQueryClient()
  const { data: contacts, isError } = useQuery({ ...contactsQuery, select: directory, enabled: active || requestIds === undefined })
  const previous = useRef(requestIds)
  useEffect(() => {
    if (previous.current !== requestIds) void client.invalidateQueries({ queryKey: contactsQuery.queryKey })
    previous.current = requestIds
  }, [client, requestIds])
  return { contacts, error: isError ? 'Couldn’t load friends.' : '',
    refresh: () => { void client.invalidateQueries({ queryKey: contactsQuery.queryKey }) } }
}
