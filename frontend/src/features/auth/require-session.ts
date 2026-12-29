import { type QueryClient } from '@tanstack/react-query'
import { redirect } from '@tanstack/react-router'
import { getAuthSession } from './server/session'
import { roomDestination } from './login-state'

export function checkSession(client: QueryClient) {
  const started = Date.now()
  return client.fetchQuery({
    queryKey: ['session'], queryFn: () => getAuthSession(), gcTime: 0,
    retry: failures => failures === 0 && Date.now() - started < 2000,
    retryDelay: 300,
  })
}

export async function requireDesktopSession(client: QueryClient, next?: string) {
  const destination = roomDestination(next)
  const session = await checkSession(client).catch(() => {
    throw redirect({ to: '/login', search: { error: 'unavailable', next: destination } })
  })
  if (!session && (next === '/' || next === '/welcome')) return null
  if (!session) throw redirect({ to: '/login', search: { next: destination } })
  return session
}
