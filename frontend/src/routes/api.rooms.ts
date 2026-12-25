import { createFileRoute } from '@tanstack/react-router'
import { handleRoomRequest } from '../features/rooms/live-api.server'

export const Route = createFileRoute('/api/rooms')({
  server: { handlers: { GET: handleRoomRequest, POST: handleRoomRequest } },
})
