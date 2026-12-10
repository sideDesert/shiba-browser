import { redirect } from '@tanstack/react-router'
import { getAuthSession } from './server/session'
import { roomDestination } from './login-state'

export async function requireDesktopSession(next?: string) {
  const destination = roomDestination(next)
  const session = await getAuthSession().catch(() => {
    throw redirect({ to: '/login', search: { error: 'unavailable', next: destination } })
  })
  if (!session) throw redirect({ to: '/login', search: { next: destination } })
  return session
}
