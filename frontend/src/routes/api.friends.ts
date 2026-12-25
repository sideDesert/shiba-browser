import { createFileRoute } from '@tanstack/react-router'
import { handleFriendsRequest } from '../features/friends/friends-api.server'

export const Route = createFileRoute('/api/friends')({
  server: { handlers: { GET: handleFriendsRequest, POST: handleFriendsRequest } },
})
