import { json, privateHeaders } from '../lib/private-response.server'
import { createFileRoute } from '@tanstack/react-router'
import { authorizedBackend, isSameOrigin } from '../features/auth/server/identity.server'

async function icons({ request }: { request: Request }) {
  const writing = request.method === 'PATCH'
  if (writing && !isSameOrigin(request)) return new Response(null, { status: 403, headers: privateHeaders })
  const { response } = await authorizedBackend('/api/lounge-icons' + new URL(request.url).search, {
    method: request.method, body: writing ? await request.text() : undefined,
  })
  if (!response.ok) return json({ message: 'Could not sync Lounge icons.' }, response.status)
  return json(await response.json())
}

export const Route = createFileRoute('/api/lounge-icons')({
  server: { handlers: { GET: icons, PATCH: icons } },
})
