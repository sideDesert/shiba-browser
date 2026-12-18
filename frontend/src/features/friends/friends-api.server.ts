import { httpsPicture } from '../../shared/picture'
import { z } from 'zod'
import { authorizedBackend, isSameOrigin } from '../auth/server/identity.server'
import { friendAction, type Contacts } from './friends-schema'

const headers = { 'Cache-Control': 'private, no-store' }
const user = z.object({ id: z.uuid(), display_name: z.string(), friend_number: z.number().int().positive().optional(), avatar_url: z.string().nullish() })
  .transform(({ id, display_name, friend_number, avatar_url }) => {
    return { id, name: display_name, friendNumber: friend_number, portrait: httpsPicture(avatar_url) }
  })
const searchResults = z.object({ users: z.array(user) })
const accepted = z.object({ friends: z.array(z.object({ friend: user })) })
const requests = z.object({
  received: z.array(z.object({ id: z.uuid(), from_user: user })),
  sent: z.array(z.object({ id: z.uuid(), to_user: user })),
})

class FriendError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

async function backend<T>(path: string, schema: z.ZodType<T>, options?: RequestInit) {
  const { response } = await authorizedBackend(path, options)
  if (response.ok) return schema.parse(await response.json())
  if (response.status === 401) throw new FriendError(401, 'Sign in to see friends.')
  if (response.status === 409) throw new FriendError(409, 'A friendship or request already exists.')
  if (response.status === 404) throw new FriendError(404, 'This account or request is no longer available.')
  if (response.status === 400) throw new FriendError(400, 'This friend request is invalid.')
  throw new FriendError(502, 'Could not reach Friends.')
}

async function get(request: Request) {
  const query = new URL(request.url).searchParams.get('q')
  if (query !== null) {
    const term = query.trim()
    if (term.length < 2 || term.length > 100) throw new FriendError(400, 'Enter between 2 and 100 characters.')
    const me = await backend('/api/users/me', z.object({ id: z.uuid() }))
    const { users } = await backend('/api/users/search?' + new URLSearchParams({ q: term, limit: '10' }), searchResults)
    return Response.json(users.filter(user => user.id !== me.id), { headers })
  }
  const { friends } = await backend('/api/friends', accepted)
  const { sent, received } = await backend('/api/friends/requests', requests)
  const me = await backend('/api/users/me', z.object({ friend_number: z.number().int().positive().optional() }))
  const data: Contacts = {
    myFriendNumber: me.friend_number,
    friends: friends.map(({ friend }) => friend),
    received: received.map(({ id, from_user }) => ({ id, person: from_user })),
    sent: sent.map(({ id, to_user }) => ({ id, person: to_user })),
  }
  return Response.json(data, { headers })
}

async function post(request: Request) {
  if (!isSameOrigin(request)) throw new FriendError(403, 'A same-origin request is required.')
  if ((request.headers.get('content-type') ?? '').split(';')[0] !== 'application/json') throw new FriendError(415, 'Send a JSON request.')
  const body = friendAction.safeParse(await request.json().catch(() => null))
  if (!body.success) throw new FriendError(400, 'Choose a valid friend request and account.')
  const { action, id } = body.data
  if (action === 'invite') {
    await backend('/api/friends/request', z.object({ id: z.uuid() }), { method: 'POST', body: JSON.stringify({ to_user_id: id }) })
  } else if (action === 'remove') {
    await backend('/api/friends/' + id, z.object({ message: z.string() }), { method: 'DELETE' })
  } else {
    await backend('/api/friends/requests/' + id + '/' + action, z.object({ message: z.string() }), { method: 'POST' })
  }
  return new Response(null, { status: 204, headers })
}

export async function handleFriendsRequest(request: Request) {
  try {
    return await (request.method === 'GET' ? get(request) : post(request))
  } catch (issue) {
    const error = issue instanceof FriendError ? issue : new FriendError(502, 'Could not reach Friends.')
    return Response.json({ message: error.message }, { status: error.status, headers })
  }
}
