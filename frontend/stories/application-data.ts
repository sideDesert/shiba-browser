import { liveApi, type LiveMessage, type LiveRoom } from '../src/features/rooms/live-api'
import type { GroupMember } from '../src/features/rooms/room-contracts'
import type { Contacts } from '../src/features/friends/friends-schema'

const people: Record<string, string> = {
  Maya: 'maya',
  Theo: 'theo',
  Nina: 'nina',
  June: 'flower',
  Alex: 'star',
  Kai: 'leaf',
  You: 'star',
  Yuki: 'flower',
}

const initial = [
  ['Maya', 'Everyone here?'],
  ['Theo', 'Just got home.'],
  ['Nina', 'What are we watching?'],
  ['You', 'How about April Skies?'],
  ['Theo', 'That’s the one!'],
  ['Maya', 'I love that opening shot.'],
  ['Nina', 'Give me two minutes.'],
  ['You', 'I’ll start the room.'],
] as const

export const selfId = crypto.randomUUID()
const json = Response.json.bind(Response)
const done = () => new Response(null, { status: 204 })
const failure = (message: string) => json({ message }, { status: 400 })

export type Scenario = 'incoming' | 'outgoing' | 'failed' | 'many' | 'empty' | 'retry'
export function connectPreview(threads?: Map<string, string>, scenario?: Scenario) {
  const accounts = ['You', 'Maya', 'Theo', 'Nina', 'June', 'Alex', 'Kai', 'Yuki', 'Emi'].map((name, i) =>
    ({ id: i ? crypto.randomUUID() : selfId, name, friendNumber: 100001 + i }))
  const contacts: Contacts = { myFriendNumber: 100001, friends: accounts.slice(1, 7),
    received: [{ id: crypto.randomUUID(), person: accounts[7] }], sent: [] }
  if (scenario === 'empty' || scenario === 'retry') contacts.friends = []
  if (scenario === 'many') {
    for (let i = 0; i < 46; i++) contacts.friends.push({ id: crypto.randomUUID(), name: 'Friend ' + i, friendNumber: 101000 + i })
  }
  let offline = scenario === 'retry'
  let session = scenario === 'incoming' || scenario === 'outgoing' || scenario === 'failed' ? {
    id: crypto.randomUUID(), name: 'Maya', peer: accounts[1].id, mode: 'call', outgoing: scenario === 'outgoing', accepted: false,
  } : null
  const icons: Record<string, string> = Object.fromEntries(accounts.map(p => [p.id, people[p.name] ?? 'leaf']))
  const rooms: LiveRoom[] = []
  const members = new Map<string, GroupMember[]>()
  let lastSentAt = 0
  const history = new Map<string, LiveMessage[]>()
  const files = new Map<string, string>()
  function add(name: string, count: number, screeningState: LiveRoom['screeningState'] = 'idle', screeningViewers?: number) {
    const room: LiveRoom = { id: crypto.randomUUID(), name, role: 'admin', memberCount: count, screeningState, screeningViewers }
    rooms.push(room)
    members.set(room.id, accounts.slice(0, count).map(p => ({ ...p, role: p.id === selfId ? 'admin' : 'member' })))
    return room
  }
  const film = add('Film Club', 4)
  if (threads) {
    threads.set(film.name, film.id)
    for (const person of accounts.slice(1, 4)) {
      threads.set(person.name, person.id)
      history.set(person.id, ['Free tonight?', 'Yeah, want to watch something?', 'I’ve got a film picked out.'].map((content, i) => ({
        id: crypto.randomUUID(), userId: i === 1 ? selfId : person.id, author: i === 1 ? 'You' : person.name,
        content, createdAt: new Date(Date.now() - (3 - i) * 60000).toISOString(),
      })))
    }
  }
  add('Sunday Cinema', 9, 'screening', 3)
  add('Late Show', 3, 'call', 2)
  add('Tokyo Radio', 5)
  history.set(film.id, initial.map(([author, content], i) => ({
    id: crypto.randomUUID(), userId: accounts.find(p => p.name === author)!.id,
    author, content, createdAt: new Date(Date.now() - (initial.length + 1 - i) * 60000).toISOString(),
  })))

  const inviteCodes = new Map<string,string>()
  const muted = new Set<string>()
  const callId = crypto.randomUUID()
  const original = window.fetch
  const subscribe = liveApi.subscribe
  liveApi.subscribe = () => () => {}
  window.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input.toString(), location.href)
    const { pathname, searchParams: q } = url
    if (url.origin === location.origin && pathname === '/api/profile') {
      if (init.method && init.method !== 'GET') return failure('Profile changes are disabled in preview.')
      return json(q.has('target') ? { is_active: false } : { displayName: 'Maya', avatarUrl: '' })
    }
    if (url.origin !== location.origin || !['/api/rooms', '/api/friends', '/api/notifications', '/api/lounge-icons',
      '/api/attachments', '/api/pictures'].includes(pathname)) return original(input, init)
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {}
    if (pathname === '/api/notifications') return json([])
    if (pathname === '/api/lounge-icons') {
      if (init.method === 'PATCH') {
        if (body.icon) icons[selfId] = body.icon
        else delete icons[selfId]
        return json(body)
      }
      return json(icons)
    }
    if (pathname === '/api/attachments' || pathname === '/api/pictures') {
      if (!(init.body instanceof File)) return failure('Choose an image.')
      const id = crypto.randomUUID()
      files.set(id, URL.createObjectURL(init.body))
      return json(pathname === '/api/attachments' ? { id } : { url: 'https://example.test/' + id })
    }
    if (pathname === '/api/friends') {
      const term = (q.get('q') || '').toLowerCase()
      if (term) return json(accounts.slice(1).filter(p => (p.name + ' #' + p.friendNumber).toLowerCase().includes(term)))
      if (!body.action) return json(contacts)
      const person = accounts.find(p => p.id === body.id)
      if (body.action === 'invite' && person) contacts.sent.push({ id: crypto.randomUUID(), person })
      if (body.action === 'withdraw') contacts.sent = contacts.sent.filter(r => r.id !== body.id)
      if (body.action === 'remove') contacts.friends = contacts.friends.filter(p => p.id !== body.id)
      const request = contacts.received.find(r => r.id === body.id)
      if (request) {
        if (body.action === 'accept') contacts.friends.push(request.person)
        contacts.received = contacts.received.filter(r => r !== request)
      }
      return done()
    }
    const id = q.get('room') ?? q.get('peer') ?? ''
    const room = rooms.find(r => r.id === id)
    const roster = members.get(id) ?? []
    const posts = history.get(id) ?? []
    const action = q.get('action')
    switch (action) {
      case 'rooms':
        if (offline) {
          offline = false
          return failure('Offline')
        }
        return json(scenario === 'empty' ? [] : rooms)
      case 'call': return json(room && room.screeningViewers ? room.id : null)
      case 'members': return json(roster)
      case 'create': return json(add(body.name, 1))
      case 'join': return json(rooms.find(r => r.id === body.inviteCode) ?? add('Guest room', 2))
      case 'session':
        if (body.action === 'accept' && scenario === 'failed') return failure('Invitation expired')
        if (body.action === 'end') session = null
        if (body.action === 'accept' && session) session.accepted = true
        if (body.action === 'call' || body.action === 'screening') {
          const peer = accounts.find(person => person.id === body.id)
          if (peer) session = { id: crypto.randomUUID(), name: peer.name, peer: peer.id, mode: body.action, outgoing: true, accepted: false }
        }
        return json(session)
      case 'invitations': return json([])
      case 'receipts': return json(2)
      case 'read-message': return done()
      case 'edit-message':
        history.set(id, posts.map(post => post.id === body.messageId ? { ...post, content: body.content } : post))
        return done()
      case 'delete-message':
        history.set(id, posts.filter(post => post.id !== body.messageId))
        return done()
      case 'moderation': return json({ id:callId, browser:true, participants:roster.map(p=>({user_id:p.id,is_muted:muted.has(p.id)})) })
      case 'mute': muted.add(body.memberId); return done()
      case 'unmute': muted.delete(body.memberId); return done()
      case 'kick':
      case 'end-call': return done()
      case 'regenerate-invite': inviteCodes.set(id,crypto.randomUUID()); return json(inviteCodes.get(id))
      case 'invite': return json(inviteCodes.get(id) ?? id)
      case 'history':
      case 'direct-history': return json(posts)
      case 'send':
      case 'direct-send': {
        const reply = posts.find(p => p.id === body.replyToId)
        lastSentAt = Math.max(Date.now(), lastSentAt + 1)
        const post = { id: crypto.randomUUID(), author: 'You', userId: selfId, createdAt: new Date(lastSentAt).toISOString(),
          content: body.content, mentions: body.mentions, reply }
        history.set(id, [...posts, post])
        return json(post)
      }
      case 'delete-room':
      case 'leave-room':
        if (room) rooms.splice(rooms.indexOf(room), 1)
        return done()
      case 'update-room':
        if (room) Object.assign(room, body)
        return done()
      case 'add-friends': {
        const added = contacts.friends.filter(p => body.friendIds.includes(p.id) && !roster.some(m => m.id === p.id))
        roster.push(...added)
        if (room) room.memberCount = roster.length
        return json({ added: added.length })
      }
      case 'remove-member':
        const remaining = roster.filter(p => p.id !== body.memberId)
        members.set(id, remaining)
        if (room) room.memberCount = remaining.length
        return done()
      case 'promote-member':
      case 'demote-member': {
        const member = roster.find(m => m.id === body.memberId)
        if (member) member.role = action === 'promote-member' ? 'admin' : 'member'
        return done()
      }
      default: return failure('Unavailable in preview.')
    }
  }
  function view(event: MouseEvent) {
    const link = event.target instanceof Element && event.target.closest('a[href^="/api/attachments?"]')
    if (!(link instanceof HTMLAnchorElement)) return
    event.preventDefault()
    const image = files.get(new URL(link.href).searchParams.get('id') ?? '')
    if (image) window.open(image, '_blank', 'noopener,noreferrer')
  }
  document.addEventListener('click', view)
  return () => {
    document.removeEventListener('click', view)
    window.fetch = original
    liveApi.subscribe = subscribe
    files.forEach(url => URL.revokeObjectURL(url))
  }
}
