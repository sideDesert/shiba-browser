import { useState } from 'react'

export const people = [
  { id: 'leena', friendNumber: 100002, name: 'Leena Shah' }, { id: 'sam', friendNumber: 100003, name: 'Sam Rivera' },
  { id: 'nina', friendNumber: 100004, name: 'Nina Chen' }, { id: 'jordan', friendNumber: 100005, name: 'Jordan Lee' },
  { id: 'theo', friendNumber: 100006, name: 'Theo Park' }, { id: 'maya', friendNumber: 100007, name: 'Maya Rao' },
  { id: 'elliot', friendNumber: 100008, name: 'Elliot Kim' }, { id: 'imani', friendNumber: 100009, name: 'Imani Brooks' },
]
export type Person = { id: string; name: string; friendNumber?: number }
export type Page = 'Friends' | 'Requests' | 'Group settings' | 'Invite friends'
export type Model = ReturnType<typeof usePeople>

export function usePeople(initial: Page, groupName = 'Friday Film Club', initialMembers = ['leena']) {
  const [page, setPage] = useState<Page>(initial)
  const [query, setQuery] = useState('')
  const [name, setName] = useState(groupName)
  const [photo, setPhoto] = useState('')
  const [friends, setFriends] = useState(['leena', 'sam', 'nina'])
  const [members, setMembers] = useState(initialMembers)
  const [incoming, setIncoming] = useState(['maya', 'theo'])
  const [sent, setSent] = useState(['elliot'])
  const [invited, setInvited] = useState<string[]>([])
  const [message, announce] = useState('')
  const show = (next: Page) => { setPage(next); setQuery(''); announce('') }
  const respond = (person: Person, accept: boolean) => {
    setIncoming(list => list.filter(id => id !== person.id))
    if (accept) setFriends(list => [...list, person.id])
    announce(accept ? person.name + ' added to friends.' : 'Request declined.')
  }
  return { page, query, name, photo, friends, members, incoming, sent, invited, message,
    show, setQuery, setName, setPhoto, setMembers, setSent, setInvited, announce, respond }
}
