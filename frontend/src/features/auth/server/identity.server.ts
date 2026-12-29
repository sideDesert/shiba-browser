import { RequestFailure } from '../../../lib/private-response.server'
import { z } from 'zod'
import { fetchResponse } from '../../../lib/api'
import { deleteCookie, getCookie, getRequest, getRequestUrl, setCookie } from '@tanstack/react-start/server'

const accessCookie = 'shiba_access'
const refreshCookie = 'shiba_refresh'

export function isSameOrigin(request: Request) {
  return request.headers.get('origin') === (process.env.SHIBA_PUBLIC_ORIGIN || new URL(request.url).origin)
}

export async function jsonInput(request: Request, unsupported: () => RequestFailure, forbiddenCode?: string) {
  if (!isSameOrigin(request)) throw new RequestFailure(403, 'A same-origin request is required.', forbiddenCode)
  if ((request.headers.get('content-type') ?? '').split(';')[0] !== 'application/json') throw unsupported()
  return request.json().catch(() => null)
}

export function posted(body?: Record<string, unknown>, method = 'POST'): RequestInit {
  return { method, body: JSON.stringify(body) }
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

const requestRenewals = new WeakMap<Request, Promise<string | 401 | 502>>()

async function renewSession(): Promise<string | 401 | 502> {
  const refresh = getCookie(refreshCookie)
  if (!refresh) return 401
  const renewal = await requestBackend('/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refresh }),
  })
  if (renewal.ok) return establishSession(await renewal.json())
  if (renewal.body) await renewal.body.cancel()
  if (renewal.status !== 401) return 502
  clearSession()
  return 401
}

export async function authorizedBackend(path: string, options: RequestInit = {}) {
  const denied = () => ({ response: new Response(null, { status: 401 }), access: null })
  type Attempt = { phase: 'initial' | 'retry'; access: string } | { phase: 'renew' }
  const access = getCookie(accessCookie)
  let attempt: Attempt = access ? { phase: 'initial', access } : { phase: 'renew' }
  while (true) {
    if (attempt.phase === 'renew') {
      const request = getRequest()
      const renewal = requestRenewals.get(request) ?? renewSession()
      requestRenewals.set(request, renewal)
      const token = await renewal
      if (token === 401) return denied()
      if (token === 502) return { response: new Response(null, { status: 502 }), access: null }
      attempt = { phase: 'retry', access: token }
    }

    const headers = new Headers(options.headers)
    headers.delete('Authorization')
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    if (attempt.phase === 'retry') headers.delete('If-None-Match')
    const response = await requestBackend(path, { ...options, headers: { ...Object.fromEntries(headers), Authorization: 'Bearer ' + attempt.access } })
    if (response.status === 304 && !headers.has('If-None-Match')) return { response, access: null }
    const unknownIdentity = path === '/api/users/me' && response.status === 404
    if (response.status !== 401 && !unknownIdentity) return { response, access: attempt.access }
    if (response.body) await response.body.cancel()
    if (attempt.phase === 'retry') {
      clearSession()
      return denied()
    }
    attempt = { phase: 'renew' }
  }
}

export function backendClient(failure: (response: Response, path: string) => RequestFailure | Promise<RequestFailure>) {
  async function fetch(path: string, options?: RequestInit, validator?: string) {
    const { response, access } = await authorizedBackend(path, options)
    if (response.status === 304 && access && validator && response.headers.get('etag') === validator) return { response, access }
    if (!response.ok || !access) throw await failure(response, path)
    return { response, access }
  }
  async function read<T>(path: string, schema: z.ZodType<T>, options?: RequestInit) {
    const { response } = await fetch(path, options)
    return schema.parse(await response.json())
  }
  async function discard(path: string, options?: RequestInit) {
    const { response, access } = await fetch(path, options)
    if (response.body) await response.body.cancel()
    return access
  }
  function open(path: string, tag?: string) {
    return fetch(path, tag ? { headers: { 'If-None-Match': tag } } : undefined, tag)
  }
  return { read, discard, open }
}

export async function readSession() {
  const { response } = await authorizedBackend('/api/users/me')
  if (response.status === 401) return null
  if (!response.ok) throw new Error('Identity service unavailable')
  const user = userSchema.parse(await response.json())
  return { displayName: user.display_name, userId: user.id }
}
