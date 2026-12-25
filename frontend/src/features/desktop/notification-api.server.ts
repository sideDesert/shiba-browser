import { handlePush } from './push.server'
import { authorizedBackend, isSameOrigin } from '../auth/server/identity.server'
import { z } from 'zod'

const command = z.union([
  z.strictObject({ kind: z.enum(['direct', 'group']), id: z.uuid() }),
  z.strictObject({ action: z.literal('dismiss'), scope: z.enum(['item', 'stack', 'all']),
    kind: z.enum(['direct', 'group', 'request']), id: z.uuid() }),
  z.strictObject({ action: z.literal('undo'), id: z.uuid() }),
])

export async function handleNotifications({ request }: { request: Request }) {
  if (new URL(request.url).searchParams.get('push') === '1') return handlePush(request)
  const headers = { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json' }
  let path = '/api/notifications'
  let options: RequestInit = {}
  if (request.method === 'POST') {
    if (!isSameOrigin(request)) return new Response(null, { status: 403 })
    const body = command.safeParse(await request.json().catch(() => null))
    if (!body.success) return new Response(null, { status: 400 })
    options = { method: 'POST', body: JSON.stringify(body.data) }
  } else {
    const url = new URL(request.url)
    const query = new URLSearchParams({ origin: process.env.SHIBA_PUBLIC_ORIGIN || url.origin })
    for (const key of ['panel', 'before', 'id']) {
      const value = url.searchParams.get(key)
      if (value) query.set(key, value)
    }
    path += '?' + query
  }
  const { response } = await authorizedBackend(path, options)
  return new Response(response.body, { status: response.status, headers })
}
