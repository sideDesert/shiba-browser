import { disablePush } from '../../desktop/push.server'
import { tokenCharacters } from '../../../lib/identifiers'
import { deleteCookie, getCookie, getRequestUrl, setCookie } from '@tanstack/react-start/server'
import { roomDestination, type LoginIssue } from '../login-state'
import { clearSession, cookieOptions, establishSession, isSameOrigin, requestBackend } from './identity.server'

const stateCookie = 'shiba_oauth_state'
const returnCookie = 'shiba_oauth_destination'
const callbackPath = '/auth/google/callback'

function validState(state: string) {
  return state.length > 0 && state.length <= 256 && Array.from(state).every(letter => tokenCharacters.includes(letter) || letter === '=')
}

function redirectTo(location: string) {
  return new Response(null, {
    status: 303,
    headers: { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  })
}

function login(issue?: LoginIssue, next?: string) {
  const params = new URLSearchParams()
  if (issue) params.set('error', issue)
  if (next) params.set('next', next)
  return redirectTo(params.size ? '/login?' + params : '/login')
}

export async function startGoogleLogin() {
  const next = roomDestination(getRequestUrl().searchParams.get('next'))
  try {
    const response = await requestBackend('/auth/google')
    const location = response.headers.get('location')
    if (response.status !== 307 || !location) return login('unavailable', next)
    const destination = new URL(location)
    const state = destination.searchParams.get('state')
    if (destination.origin !== 'https://accounts.google.com' || !state || !validState(state)) {
      return login('unavailable', next)
    }
    setCookie(stateCookie, state, { ...cookieOptions(callbackPath), maxAge: 600 })
    if (next) setCookie(returnCookie, state + ':' + next, { ...cookieOptions(callbackPath), maxAge: 600 })
    return redirectTo(destination.href)
  } catch {
    return login('unavailable', next)
  }
}

export async function finishGoogleLogin() {
  const query = getRequestUrl().searchParams
  const state = getCookie(stateCookie)
  const saved = getCookie(returnCookie)
  const next = state && saved && saved.startsWith(state + ':') ? roomDestination(saved.slice(state.length + 1)) : undefined
  if (saved) deleteCookie(returnCookie, cookieOptions(callbackPath))
  deleteCookie(stateCookie, cookieOptions(callbackPath))
  if (!state || state !== query.get('state') || !validState(state)) return login('expired')
  if (query.get('error') === 'access_denied') return login('cancelled', next)
  if (query.has('error')) return login('unavailable', next)
  const code = query.get('code')
  if (!code) return login('expired')
  try {
    const params = new URLSearchParams({ code, state })
    const response = await requestBackend(callbackPath + '?' + params, {
      headers: { Cookie: 'oauth_state=' + state },
    })
    if (!response.ok) return login(response.status === 400 ? 'expired' : 'unavailable', next)
    establishSession(await response.json())
    return redirectTo(next ?? '/')
  } catch {
    return login('unavailable', next)
  }
}

export async function signOut(request: Request) {
  if (!isSameOrigin(request)) {
    return new Response('Forbidden', { status: 403, headers: { 'Cache-Control': 'no-store' } })
  }
  await disablePush().catch(() => undefined)
  clearSession()
  deleteCookie(stateCookie, cookieOptions(callbackPath))
  return redirectTo('/?app=lounge')
}
