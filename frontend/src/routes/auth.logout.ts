import { createFileRoute } from '@tanstack/react-router'
import { signOut } from '../features/auth/server/google.server'

export const Route = createFileRoute('/auth/logout')({
  server: { handlers: { POST: ({ request }) => signOut(request) } },
})
