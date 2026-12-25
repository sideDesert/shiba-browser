import { json } from '../lib/private-response.server'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { authorizedBackend, clearSession, isSameOrigin } from '../features/auth/server/identity.server'
import { profileSchema } from '../features/desktop/profile'

const backendProfile = z.object({ display_name: z.string(), email: z.string().optional(), avatar_url: z.string().nullish() })
const profileUpdate = profileSchema.partial({ avatarUrl: true })

async function profile({ request }: { request: Request }) {
  const method = request.method
  if (method !== 'GET' && !isSameOrigin(request)) return json({ message: 'A same-origin request is required.' }, 403)
  const target = new URL(request.url).searchParams.get('target')
  if (method === 'DELETE' || (method === 'GET' && target !== null)) return browserOrAccount(target, method)

  let options: RequestInit | undefined
  if (method === 'PATCH') {
    const input = profileUpdate.safeParse(await request.json().catch(() => null))
    if (!input.success) return json({ message: 'The display name or profile picture is invalid.' }, 400)
    const { displayName, avatarUrl } = input.data
    options = { method, body: JSON.stringify({ display_name: displayName, avatar_url: avatarUrl }) }
  }
  const unavailable = () => json({ message: 'Couldn’t reach your profile.' }, 502)
  try {
    const { response } = await authorizedBackend('/api/users/me', options)
    if (response.status === 401) return json({ message: 'Sign in to edit your profile.' }, 401)
    if (!response.ok) return unavailable()
    const user = backendProfile.parse(await response.json())
    const avatarUrl = profileSchema.shape.avatarUrl.catch('').parse(user.avatar_url)
    return json({ displayName: user.display_name, email: user.email, avatarUrl })
  } catch {
    return unavailable()
  }
}

async function browserOrAccount(target: string | null, method: string) {
  const deleting = method === 'DELETE'
  if (target !== 'browser' && !(deleting && target === 'account')) return json({ message: 'Invalid target.' }, 400)
  const path = target === 'account' ? '' : deleting ? '/browser/profile' : '/browser/status'
  const { response } = await authorizedBackend('/api/users/me' + path, { method })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    return json({ message: (error && error.message) || 'Could not complete your request.' }, response.status)
  }
  if (!deleting) return json(await response.json())
  if (target === 'account') clearSession()
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
}

export const Route = createFileRoute('/api/profile')({
  server: { handlers: { GET: profile, DELETE: profile, PATCH: profile } },
})
