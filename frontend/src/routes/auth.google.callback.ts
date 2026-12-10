import { createFileRoute } from '@tanstack/react-router'
import { finishGoogleLogin } from '../features/auth/server/google.server'

export const Route = createFileRoute('/auth/google/callback')({
  server: { handlers: { GET: () => finishGoogleLogin() } },
})
