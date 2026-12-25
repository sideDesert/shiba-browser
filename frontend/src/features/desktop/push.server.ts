import { deleteCookie, getCookie, setCookie } from '@tanstack/react-start/server'
import { z } from 'zod'
import { authorizedBackend, cookieOptions, isSameOrigin, posted } from '../auth/server/identity.server'

const path = '/api/notifications/push'
const cookie = 'shiba_push'
const subscription = z.object({
  endpoint: z.string().max(2048),
  keys: z.object({ auth: z.string().max(32), p256dh: z.string().max(100) }),
})

export async function disablePush() {
  const device = getCookie(cookie)
  if (device) {
    const { response } = await authorizedBackend(path, { method: 'DELETE', headers: { 'X-Push-Device': device } })
    if (!response.ok) return response
    deleteCookie(cookie, cookieOptions())
  }
  return new Response(null, { status: 204 })
}

export async function handlePush(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json' }
  if (request.method === 'GET') {
    const { response } = await authorizedBackend(path, { headers: { 'X-Push-Device': getCookie(cookie) ?? '' } })
    return new Response(response.body, { status: response.status, headers })
  }
  if (!isSameOrigin(request)) return new Response(null, { status: 403 })
  const body = await request.json().catch(() => null)
  if (body && body.action === 'disable') return disablePush()
  const sub = subscription.safeParse(body)
  if (!sub.success) return new Response(null, { status: 400 })
  const { response } = await authorizedBackend(path, posted(sub.data))
  if (!response.ok) return new Response(null, { status: response.status })
  const { device } = z.object({ device: z.uuid() }).parse(await response.json())
  setCookie(cookie, device, { ...cookieOptions(), maxAge: 365 * 86400 })
  return new Response(null, { status: 204 })
}
