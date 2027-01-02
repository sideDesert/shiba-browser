import assert from 'node:assert/strict'
import { test } from 'node:test'
import server from '../dist/server/server.js'

const appOrigin = 'https://shiba.example'
const apiOrigin = 'https://backend.example'
const oauthState = 'test-state_123='
const callbackParams = new URLSearchParams({ state: oauthState, code: 'one-time-code' })
const tokens = {
  access_token: 'private-access-credential',
  refresh_token: 'private-refresh-credential',
  expires_in: 3600,
}

function browser(path, options = {}) {
  return server.fetch(new Request(appOrigin + path, options))
}

function mockBackend(t, handle) {
  const previousOrigin = process.env.SHIBA_API_URL
  process.env.SHIBA_API_URL = apiOrigin
  t.after(() => {
    if (previousOrigin === undefined) delete process.env.SHIBA_API_URL
    else process.env.SHIBA_API_URL = previousOrigin
  })
  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const request = new Request(input, options)
    requests.push(request)
    assert.equal(new URL(request.url).origin, apiOrigin)
    assert.equal(request.redirect, 'manual')
    return handle(request)
  })
  return requests
}

function cookieHeader(response) {
  return response.headers.getSetCookie()
    .filter((cookie) => !cookie.includes('Max-Age=0'))
    .map((cookie) => cookie.split(';')[0])
    .join('; ')
}

function assertLoginRedirect(response, path) {
  assert.equal(response.status, 303)
  assert.equal(response.headers.get('location'), path)
  assert.equal(response.headers.get('cache-control'), 'no-store')
}

test('Google callback grants an HTTP-only session and renders only the authenticated display name', async (t) => {
  const destination = 'https://accounts.google.com/o/oauth2/auth?state=' + encodeURIComponent(oauthState)
  const requests = mockBackend(t, (request) => {
    const url = new URL(request.url)
    switch (url.pathname) {
      case '/auth/google':
        return Response.redirect(destination, 307)
      case '/auth/google/callback':
        assert.equal(url.searchParams.get('code'), 'one-time-code')
        assert.equal(request.headers.get('cookie'), 'oauth_state=' + oauthState)
        return Response.json(tokens)
      case '/api/users/me':
        assert.equal(request.headers.get('authorization'), 'Bearer ' + tokens.access_token)
        return Response.json({ display_name: 'Aiko Tanaka' })
      default:
        throw new Error('Unexpected backend path: ' + url.pathname)
    }
  })
  const start = await browser('/auth/google')
  assertLoginRedirect(start, destination)
  assert.equal(start.headers.getSetCookie()[0].includes('Path=/auth/google/callback'), true)
  const callback = await browser('/auth/google/callback?' + callbackParams, {
    headers: { Cookie: cookieHeader(start) },
  })
  assertLoginRedirect(callback, '/')
  const cookies = callback.headers.getSetCookie()
  assert.equal(cookies.length, 3)
  assert.ok(cookies.some((cookie) => cookie.startsWith('shiba_oauth_state=') && cookie.includes('Max-Age=0')))
  for (const cookie of cookies) {
    assert.equal(cookie.includes('HttpOnly'), true)
    assert.equal(cookie.includes('Secure'), true)
    assert.equal(cookie.toLowerCase().includes('samesite=lax'), true)
  }
  const page = await browser('/', { headers: { Cookie: cookieHeader(callback) } })
  const html = await page.text()
  assert.equal(html.includes('Aiko Tanaka'), true)
  assert.ok(!html.includes(tokens.access_token))
  assert.ok(!html.includes(tokens.refresh_token))
  assert.equal(requests.length, 3)
})

test('missing or mismatched state and a cancelled flow never exchange the Google code', async (t) => {
  const requests = mockBackend(t, () => { throw new Error('Unexpected backend call') })
  for (const cookie of ['', 'shiba_oauth_state=other']) {
    const callback = await browser('/auth/google/callback?' + callbackParams, { headers: { cookie } })
    assertLoginRedirect(callback, '/login?error=expired')
  }
  const denied = await browser('/auth/google/callback?state=abc&error=access_denied', {
    headers: { Cookie: 'shiba_oauth_state=abc' },
  })
  assertLoginRedirect(denied, '/login?error=cancelled')
  assert.equal(requests.length, 0)
})

test('an expired access token can renew a session; a temporary outage preserves its credentials', async (t) => {
  let refreshStatus = 200
  mockBackend(t, async (request) => {
    if (new URL(request.url).pathname === '/auth/refresh') {
      assert.equal(request.method, 'POST')
      assert.deepEqual(await request.json(), { refresh_token: tokens.refresh_token })
      return Response.json(tokens, { status: refreshStatus })
    }
    assert.equal(new URL(request.url).pathname, '/api/users/me')
    if (request.headers.get('authorization') === 'Bearer expired') return new Response(null, { status: 401 })
    return Response.json({ display_name: 'Aiko Tanaka' })
  })
  const headers = { Cookie: 'shiba_access=expired; shiba_refresh=' + tokens.refresh_token }
  const renewed = await browser('/', { headers })
  assert.equal((await renewed.text()).includes('Aiko Tanaka'), true)
  assert.equal(renewed.headers.getSetCookie().length, 2)
  refreshStatus = 503
  const outage = await browser('/login', { headers })
  const unavailable = await outage.text()
  assert.ok(unavailable.includes('Retry session'))
  assert.ok(!unavailable.includes('Continue with Google'))
  assert.equal(outage.headers.getSetCookie().length, 0)
  refreshStatus = 401
  const expired = await browser('/login', { headers })
  assert.equal((await expired.text()).includes('Continue with Google'), true)
  assert.ok(expired.headers.getSetCookie().every((cookie) => cookie.includes('Max-Age=0')))
  assert.equal(expired.headers.getSetCookie().length, 2)
})

test('a brief identity outage recovers on the protected route without a login redirect', async t => {
  let failures = 1
  const requests = mockBackend(t, request => {
    assert.equal(new URL(request.url).pathname, '/api/users/me')
    if (failures-- > 0) return new Response(null, { status: 503 })
    return Response.json({ display_name: 'Mina' })
  })
  const headers = { cookie: 'shiba_access=active' }
  const page = await browser('/', { headers })
  assert.equal(page.status, 200)
  assert.ok((await page.text()).includes('Mina'))
  assert.equal(requests.length, 2)
  assert.equal(page.headers.getSetCookie().length, 0)
})

test('a sustained outage offers a safe return to the invitation without starting OAuth', async t => {
  mockBackend(t, () => new Response(null, { status: 503 }))
  const headers = { cookie: 'shiba_access=active' }
  const invite = await browser('/join/test123', { headers })
  const location = new URL(invite.headers.get('location'), appOrigin)
  assert.equal(location.searchParams.get('next'), '/join/test123')
  const recovery = await browser(location.pathname + location.search, { headers })
  const html = await recovery.text()
  assert.ok(html.includes('Retry session'))
  assert.ok(html.includes('href="/join/test123"'))
  assert.ok(!html.includes('Continue with Google'))
  assert.equal(recovery.headers.getSetCookie().length, 0)
})

test('only a same-origin POST may clear the session', async () => {
  for (const origin of ['', 'https://other.example']) {
    const forbidden = await browser('/auth/logout', { method: 'POST', headers: { origin } })
    assert.equal(forbidden.status, 403)
    assert.equal(forbidden.headers.getSetCookie().length, 0)
  }
  const logout = await browser('/auth/logout', { method: 'POST', headers: { Origin: appOrigin } })
  assertLoginRedirect(logout, '/?app=lounge')
  assert.equal(logout.headers.getSetCookie().length, 3)
  assert.ok(logout.headers.getSetCookie().every((cookie) => cookie.includes('Max-Age=0')))
})

test('guests see the public tour, room links keep their destination, and signed-in users go home', async t => {
  mockBackend(t, () => Response.json({ display_name: 'Mina' }))
  const anonymous = await browser('/')
  assert.equal(anonymous.status, 200)
  assert.ok((await anonymous.text()).includes('Welcome to Shiba OS'))
  const gate = await browser('/?app=lounge')
  assert.equal(gate.status, 200)
  assert.ok((await gate.text()).includes('Continue with Google'))
  const welcome = await browser('/welcome')
  assert.equal(welcome.status, 200)
  assert.ok((await welcome.text()).includes('Welcome to Shiba OS'))
  const member = await browser('/welcome', { headers: { cookie: 'shiba_access=test' } })
  assert.equal(member.status, 200)
  assert.ok((await member.text()).includes('Welcome to Shiba OS'))
  const privacy = await browser('/privacy')
  assert.ok((await privacy.text()).includes('What does Shiba save'))
  const invitation = await browser('/join/test123')
  const signIn = new URL(invitation.headers.get('location'), appOrigin)
  assert.equal(signIn.pathname, '/login')
  assert.equal(signIn.searchParams.get('next'), '/join/test123')
  const authorized = await browser('/login', { headers: { cookie: 'shiba_access=test' } })
  assert.equal(new URL(authorized.headers.get('location'), appOrigin).pathname, '/')
})

test('Google sign-in restores only a validated destination bound to its OAuth state', async t => {
  const room = '/rooms/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee?chat=true'
  const destination = 'https://accounts.google.com/o/oauth2/auth?state=' + encodeURIComponent(oauthState)
  mockBackend(t, request => new URL(request.url).pathname === '/auth/google'
    ? Response.redirect(destination, 307) : Response.json(tokens))
  const id = room.slice(7, 43)
  const valid = [id, id.toUpperCase()].flatMap(value => ['', '?chat=true'].map(query => '/rooms/' + value + query))
  valid.push('/?app=lounge', '/?app=radio')
  const caseVariants = [['/ROOMS/' + id + '?chat=TRUE', room], ['/rooms/' + id + '?CHAT=TRUE', room]]
  const invalid = [
    'https://external.example', '//external.example', '/settings', '/?app=lounge&next=//external.example', '/?app=radio&next=//external.example',
    ...['?chat=false', '?chat=true&other=1', '/extra', '#chat'].map(suffix => '/rooms/' + id + suffix),
    ...Array.from(id, (_, index) => '/rooms/' + id.slice(0, index) + 'g' + id.slice(index + 1)),
  ]
  for (const [next, result] of [...valid.map(path => [path, path]), ...caseVariants, ...invalid.map(path => [path, '/'])]) {
    const start = await browser('/auth/google?' + new URLSearchParams({ next }))
    const callback = await browser('/auth/google/callback?' + callbackParams, { headers: { Cookie: cookieHeader(start) } })
    assertLoginRedirect(callback, result)
  }
})

test('renewed credentials get one retry before a missing identity ends the session', async t => {
  const requests = mockBackend(t, request => {
    if (new URL(request.url).pathname === '/auth/refresh') return Response.json(tokens)
    return new Response(null, { status: 404 })
  })
  const response = await browser('/login', { headers: { cookie: 'shiba_access=old; shiba_refresh=refresh' } })
  assert.deepEqual(requests.map(request => new URL(request.url).pathname), ['/api/users/me', '/auth/refresh', '/api/users/me'])
  assert.equal(requests[2].headers.get('authorization'), 'Bearer ' + tokens.access_token)
  assert.ok((await response.text()).includes('Continue with Google'))
  const cookies = response.headers.getSetCookie()
  for (const name of ['shiba_access', 'shiba_refresh']) {
    assert.ok(cookies.findLast(cookie => cookie.startsWith(name + '=')).includes('Max-Age=0'))
  }
})

test('push subscriptions require same-origin consent and logout removes this device', async t => {
  const device = '94318f13-b877-4808-9b41-b36c224628bf'
  const requests = mockBackend(t, request => {
    assert.equal(new URL(request.url).pathname, '/api/notifications/push')
    assert.equal(request.headers.get('authorization'), 'Bearer test-session')
    if (request.method === 'POST') return Response.json({ device })
    assert.equal(request.method, 'DELETE')
    assert.equal(request.headers.get('x-push-device'), device)
    return new Response(null, { status: 204 })
  })
  const cookie = 'shiba_access=test-session'
  const path = '/api/notifications?push=1'
  const body = JSON.stringify({ endpoint: 'https://fcm.googleapis.com/fcm/send/example', keys: { auth: 'secret', p256dh: 'key' } })
  const forbidden = await browser(path, { method: 'POST', headers: { cookie, origin: 'https://other.example' }, body })
  assert.equal(forbidden.status, 403)
  const enabled = await browser(path, { method: 'POST', headers: { cookie, origin: appOrigin }, body })
  assert.equal(enabled.status, 204)
  assert.ok(cookieHeader(enabled).includes('shiba_push='))
  const logout = await browser('/auth/logout', { method: 'POST', headers: {
    cookie: cookie + '; ' + cookieHeader(enabled), origin: appOrigin,
  } })
  assert.equal(logout.status, 303)
  assert.equal(requests.length, 2)
})
