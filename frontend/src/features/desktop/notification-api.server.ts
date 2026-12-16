import { authorizedBackend, isSameOrigin } from '../auth/server/identity.server'
import { z } from 'zod'

const read = z.object({ kind: z.enum(['direct', 'group']), id: z.uuid() })

export async function handleNotifications(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json' }
  let path = '/api/notifications'
  let options: RequestInit = {}
  if (request.method === 'POST') {
    if (!isSameOrigin(request)) return new Response(null, { status: 403 })
    const body = read.safeParse(await request.json().catch(() => null))
    if (!body.success) return new Response(null, { status: 400 })
    options = { method: 'POST', body: JSON.stringify(body.data) }
  } else {
    path += '?' + new URLSearchParams({ origin: process.env.SHIBA_PUBLIC_ORIGIN || new URL(request.url).origin })
  }
  const { response } = await authorizedBackend(path, options)
  return new Response(response.body, { status: response.status, headers })
}
