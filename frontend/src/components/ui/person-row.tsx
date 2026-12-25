import type { ReactNode } from 'react'
import { Avatar } from './avatar'

type Person = { name: string; portrait?: string; friendNumber?: number }

export function PersonIdentity({ person }: { person: Person }) {
  return <>
    <Avatar name={person.name} src={person.portrait} />
    <span dir="auto" className="shiba-person-name min-w-0 wrap-anywhere">
      {person.name}{person.friendNumber && <small className="ms-1 text-(--muted)">#{person.friendNumber}</small>}
    </span>
  </>
}

export function PersonRow({ person, children }: { person: Person; children?: ReactNode }) {
  return <li className="flex items-center gap-2 py-1">
    <PersonIdentity person={person} />
    {children && <div className="ms-auto flex flex-wrap items-center gap-1.5">{children}</div>}
  </li>
}
