import { endpoint, noContent, RequestFailure } from '../../lib/private-response.server'
import { httpsPicture } from '../../shared/picture'
import { z } from 'zod'
import { backendClient, jsonInput, posted } from '../auth/server/identity.server'
import { friendAction, contacts, type Contacts } from './friends-schema'

const accountId = z.object({ id: z.uuid() })
const accountNumber = z.object({ friend_number: contacts.shape.myFriendNumber })
const user = accountId.extend({ ...accountNumber.shape, display_name: z.string(), avatar_url: z.string().nullish() })
  .transform(({ id, display_name, friend_number, avatar_url }) => {
    return { id, name: display_name, friendNumber: friend_number, portrait: httpsPicture(avatar_url) }
  })
const searchResults = z.object({ users: z.array(user) })
const acknowledgement = z.object({ message: z.string() })
const accepted = z.object({ friends: z.array(z.object({ friend: user })) })
const requests = z.object({
  received: z.array(z.object({ id: z.uuid(), from_user: user })),
  sent: z.array(z.object({ id: z.uuid(), to_user: user })),
})

const unavailable = () => new RequestFailure(502, 'Could not reach Friends.')
const errors: Record<number, string> = {
  400: 'This friend request is invalid.',
  401: 'Sign in to see friends.',
  404: 'This account or request is no longer available.',
  409: 'A friendship or request already exists.',
}
const { read: backend } = backendClient(({ status }) =>
  errors[status] ? new RequestFailure(status, errors[status]) : unavailable())

async function get(request: Request) {
  const query = new URL(request.url).searchParams.get('q')
  if (query !== null) {
    const term = query.trim()
    if (term.length < 2 || term.length > 100) throw new RequestFailure(400, 'Enter between 2 and 100 characters.')
    const [me, { users }] = await Promise.all([
      backend('/api/users/me', accountId),
      backend('/api/users/search?' + new URLSearchParams({ q: term, limit: '10' }), searchResults),
    ])
    return users.filter(user => user.id !== me.id)
  }
  const [{ friends }, { sent, received }, me] = await Promise.all([
    backend('/api/friends', accepted),
    backend('/api/friends/requests', requests),
    backend('/api/users/me', accountNumber),
  ])
  return {
    myFriendNumber: me.friend_number,
    friends: friends.map(({ friend }) => friend),
    received: received.map(({ id, from_user }) => ({ id, person: from_user })),
    sent: sent.map(({ id, to_user }) => ({ id, person: to_user })),
  } satisfies Contacts
}

async function post(request: Request) {
  const body = friendAction.safeParse(await jsonInput(request, () => new RequestFailure(415, 'Send a JSON request.')))
  if (!body.success) throw new RequestFailure(400, 'Choose a valid friend request and account.')
  const { action, id } = body.data
  if (action === 'invite') {
    await backend('/api/friends/request', accountId, posted({ to_user_id: id }))
  } else if (action === 'remove') {
    await backend('/api/friends/' + id, acknowledgement, { method: 'DELETE' })
  } else {
    await backend('/api/friends/requests/' + id + '/' + action, acknowledgement, { method: 'POST' })
  }
  return noContent()
}

export const handleFriendsRequest = endpoint(request => request.method === 'GET' ? get(request) : post(request), unavailable)
