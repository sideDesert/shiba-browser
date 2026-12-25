import assert from 'node:assert/strict'
import { test } from 'node:test'
import server from '../dist/server/server.js'

const origin = 'https://shiba.test'
const id = '26c9889a-31f4-43bc-b6ec-34f4ad452b0d'
const account = { id, display_name: 'Mina', friend_number: 100021, email: 'private@example.test', google_id: 'private-id' }

function browser({ search = '', action, cookie = 'shiba_access=test', site = origin } = {}) {
  const headers = new Headers({ Cookie: cookie })
  if (action) { headers.set('content-type', 'application/json'); headers.set('origin', site) }
  return server.fetch(new Request(origin + '/api/friends' + search, {
    headers, method: action ? 'POST' : 'GET', body: action ? JSON.stringify({ id, action }) : undefined,
  }))
}

test('friends list and search expose only display fields and exclude the signed-in user', async t => {
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.headers.Authorization, 'Bearer test')
    const path = new URL(url)
    if (path.pathname === '/api/friends') return Response.json({ friends: [{ friend: account }] })
    if (path.pathname === '/api/friends/requests') return Response.json({ received: [{ id, from_user: account }], sent: [] })
    const me = { ...account, friend_number: 100022, id: '35d29b80-6a44-4753-ad18-c64002dd910f' }
    if (path.pathname === '/api/users/me') return Response.json(me)
    assert.equal(path.pathname, '/api/users/search')
    assert.ok(['mina', '#100021'].includes(path.searchParams.get('q')))
    return Response.json({ users: [me, account] })
  })
  const person = { id, name: 'Mina', friendNumber: 100021 }
  const contacts = await browser()
  assert.equal(contacts.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await contacts.json(), { myFriendNumber: 100022, friends: [person], received: [{ id, person }], sent: [] })
  assert.deepEqual(await (await browser({ search: '?q=mina' })).json(), [person])
  assert.deepEqual(await (await browser({ search: '?q=%23100021' })).json(), [person])
})

test('friends requires sign-in and restricts requests and acceptance to same-origin mutations', async t => {
  const paths = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    paths.push(new URL(url).pathname)
    assert.equal(opts.method, 'POST')
    if (paths.length === 1) assert.deepEqual(JSON.parse(opts.body), { to_user_id: id })
    return Response.json(paths.length === 1 ? { id } : { message: 'friend request accepted' })
  })
  assert.equal((await browser({ cookie: '' })).status, 401)
  assert.equal((await browser({ action: 'invite', site: 'https://other.test' })).status, 403)
  assert.equal((await browser({ action: 'unrecognized' })).status, 400)
  assert.equal((await browser({ action: 'invite' })).status, 204)
  assert.equal((await browser({ action: 'accept' })).status, 204)
  assert.deepEqual(paths, ['/api/friends/request', '/api/friends/requests/' + id + '/accept'])
})

test('invalid friend directory data is rejected without exposing backend details', async t => {
  t.mock.method(globalThis, 'fetch', () => Response.json({ friends: [{ friend: { ...account, id: 'invalid' } }] }))
  const response = await browser()
  assert.equal(response.status, 502)
  assert.deepEqual(await response.json(), { message: 'Could not reach Friends.' })
})

test('directory and search start independent reads together and renew once per request', async t => {
  let inFlight = 0
  let peak = 0
  let renewals = 0
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const path = new URL(url).pathname
    if (path === '/auth/refresh') {
      renewals++
      return Response.json({ access_token: 'new', refresh_token: 'next', expires_in: 600 })
    }
    if (opts.headers.Authorization === 'Bearer expired') return new Response(null, { status: 401 })
    assert.equal(opts.headers.Authorization, 'Bearer new')
    peak = Math.max(peak, ++inFlight)
    await new Promise(resolve => setImmediate(resolve))
    inFlight--
    return Response.json({ ...account, friends: [], received: [], sent: [], users: [] })
  })
  const cookie = 'shiba_access=expired; shiba_refresh=refresh'
  assert.equal((await browser({ cookie })).status, 200)
  assert.equal(peak, 3)
  assert.equal(renewals, 1)
  peak = 0
  assert.equal((await browser({ cookie, search: '?q=mina' })).status, 200)
  assert.equal(peak, 2)
  assert.equal(renewals, 2)
})
