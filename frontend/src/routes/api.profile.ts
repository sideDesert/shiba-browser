import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { authorizedBackend } from '../features/auth/server/identity.server'
import { profileSchema } from '../features/desktop/profile'

const backendProfile = z.object({ display_name: z.string(), avatar_url: z.string().nullish() })

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function profile(request?: Request) {
  let options: RequestInit | undefined
  if (request) {
    if (request.headers.get('origin') !== new URL(request.url).origin) {
      return json({ message: 'A same-origin request is required.' }, 403)
    }
    const input = profileSchema.safeParse(await request.json().catch(() => null))
    if (!input.success) return json({ message: 'Enter a display name and a valid HTTPS picture URL, or leave the URL blank.' }, 400)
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

export const Route = createFileRoute('/api/profile')({
  server: { handlers: {
    GET: () => profile(),
    PATCH: ({ request }) => profile(request),
  } },
})
