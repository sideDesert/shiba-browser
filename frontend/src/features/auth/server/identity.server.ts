import { z } from 'zod'
import { fetchResponse } from '../../../lib/api'
import { deleteCookie, getCookie, getRequestUrl, setCookie } from '@tanstack/react-start/server'

const accessCookie = 'shiba_access'
const refreshCookie = 'shiba_refresh'

export function isSameOrigin(request: Request) {
  return request.headers.get('origin') === (process.env.SHIBA_PUBLIC_ORIGIN || new URL(request.url).origin)
}

export function cookieOptions(path = '/') {
  return { path, httpOnly: true, sameSite: 'lax' as const, secure: getRequestUrl().protocol === 'https:' }
}

export function requestBackend(path: string, options: RequestInit = {}) {
  const origin = process.env.SHIBA_API_URL || 'http://127.0.0.1:8080'
  return fetchResponse(new URL(path, origin), {
    ...options,
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
}

const tokensSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().int().positive(),
})
const userSchema = z.object({ id: z.string().optional(), display_name: z.string() })

export function establishSession(payload: unknown) {
  const tokens = tokensSchema.parse(payload)
  const options = cookieOptions()
  setCookie(accessCookie, tokens.access_token, { ...options, maxAge: tokens.expires_in })
  setCookie(refreshCookie, tokens.refresh_token, options)
  return tokens.access_token
}

export function clearSession() {
  deleteCookie(accessCookie, cookieOptions())
  deleteCookie(refreshCookie, cookieOptions())
}

export async function authorizedBackend(path: string, options: RequestInit = {}) {
  const send = (access: string) => {
    const headers = new Headers(options.headers)
    headers.delete('Authorization')
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    return requestBackend(path, { ...options, headers: { ...Object.fromEntries(headers), Authorization: 'Bearer ' + access } })
  }
  const access = getCookie(accessCookie)
  if (access) {
    const response = await send(access)
    const unknownIdentity = path === '/api/users/me' && response.status === 404
    if (response.status !== 401 && !unknownIdentity) return { response, access }
    if (response.body) await response.body.cancel()
  }
  const denied = () => ({ response: new Response(null, { status: 401 }), access: null })
  const refresh = getCookie(refreshCookie)
  if (!refresh) return denied()
  const renewal = await requestBackend('/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refresh }),
  })
  if (renewal.status === 401) {
    clearSession()
    return denied()
  }
  if (!renewal.ok) return { response: new Response(null, { status: 502 }), access: null }
  const renewed = establishSession(await renewal.json())
  const response = await send(renewed)
  if (response.status === 401 || (path === '/api/users/me' && response.status === 404)) {
    clearSession()
    return denied()
  }
  return { response, access: renewed }
}

export async function readSession() {
  const { response } = await authorizedBackend('/api/users/me')
  if (response.status === 401) return null
  if (!response.ok) throw new Error('Identity service unavailable')
  const user = userSchema.parse(await response.json())
  return { displayName: user.display_name, userId: user.id }
}
