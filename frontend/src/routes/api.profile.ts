import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { authorizedBackend, clearSession, isSameOrigin } from '../features/auth/server/identity.server'
import { profileSchema } from '../features/desktop/profile'

const backendProfile = z.object({ display_name: z.string(), avatar_url: z.string().nullish() })
const profileUpdate = profileSchema.partial({ avatarUrl: true })

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function profile(request?: Request) {
  let options: RequestInit | undefined
  if (request) {
    if (!isSameOrigin(request)) {
      return json({ message: 'A same-origin request is required.' }, 403)
    }
    const input = profileUpdate.safeParse(await request.json().catch(() => null))
    if (!input.success) return json({ message: 'The display name or profile picture is invalid.' }, 400)
    options = {
      method: 'PATCH',
      body: JSON.stringify({ display_name: input.data.displayName, avatar_url: input.data.avatarUrl }),
    }
  }
  try {
    const { response } = await authorizedBackend('/api/users/me', options)
    if (response.status === 401) return json({ message: 'Sign in to edit your profile.' }, 401)
    if (!response.ok) return json({ message: 'Couldn’t reach your profile.' }, 502)
    const user = backendProfile.parse(await response.json())
    const avatar = profileSchema.shape.avatarUrl.safeParse(user.avatar_url ?? '')
    return json({ displayName: user.display_name, avatarUrl: avatar.success ? avatar.data : '' })
  } catch {
    return json({ message: 'Couldn’t reach your profile.' }, 502)
  }
}

async function browserOrAccount(request: Request) {
  const target = new URL(request.url).searchParams.get('target')
  const deleting = request.method === 'DELETE'
  if (deleting && !isSameOrigin(request)) return json({ message: 'A same-origin request is required.' }, 403)
  if (target !== 'browser' && !(deleting && target === 'account')) return json({ message: 'Invalid target.' }, 400)
  const path = target === 'account' ? '' : deleting ? '/browser/profile' : '/browser/status'
  const { response } = await authorizedBackend('/api/users/me' + path, { method: request.method })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    return json({ message: (error && error.message) || 'Could not complete your request.' }, response.status)
  }
  if (!deleting) return json(await response.json())
  if (target === 'account') clearSession()
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
}

export const Route = createFileRoute('/api/profile')({
  server: { handlers: {
    GET: ({ request }) => new URL(request.url).searchParams.has('target') ? browserOrAccount(request) : profile(),
    DELETE: ({ request }) => browserOrAccount(request),
    PATCH: ({ request }) => profile(request),
  } },
})
