import type { Contacts } from './friends-schema'

type Relationship =
  | { kind: 'friend' | 'sent' }
  | { kind: 'received'; requestId: string }

export function indexRelationships(directory: Contacts) {
  const byPerson = new Map<string, Relationship>()
  for (const { person, id } of directory.received) byPerson.set(person.id, { kind: 'received', requestId: id })
  for (const { person } of directory.sent) byPerson.set(person.id, { kind: 'sent' })
  for (const friend of directory.friends) byPerson.set(friend.id, { kind: 'friend' })
  return byPerson
}
