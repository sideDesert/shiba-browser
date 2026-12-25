import { createFileRoute } from '@tanstack/react-router'
import { handleNotifications } from '../features/desktop/notification-api.server'

export const Route = createFileRoute('/api/notifications')({
  server: { handlers: { GET: handleNotifications, POST: handleNotifications } },
})
