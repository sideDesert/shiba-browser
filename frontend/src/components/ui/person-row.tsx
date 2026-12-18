import type { ComponentProps, ReactNode } from 'react'
import './person-row.css'
import { Avatar } from './avatar'

type IdentityProps = {
  person: { name: string; portrait?: string; friendNumber?: number }
  avatarSize?: ComponentProps<typeof Avatar>['size']
}

export function PersonIdentity({ person, avatarSize }: IdentityProps) {
  return <>
    <Avatar name={person.name} src={person.portrait} size={avatarSize} />
    <span dir="auto" className="shiba-person-name min-w-0 wrap-anywhere">{person.name}{person.friendNumber && <small className="ms-1 text-(--muted)">#{person.friendNumber}</small>}</span>
  </>
}

type RowProps = IdentityProps & {
  as?: 'div' | 'li'
  children?: ReactNode
  className?: string
  divided?: boolean
  size?: 'person'
}

export function PersonRow({ as: Element = 'li', children, className = '', divided = true, size, ...identity }: RowProps) {
  return <Element data-size={size} className={'flex items-center gap-2 ' + (divided ? 'border-t border-(--rim) py-1.5 text-[13px] ' : 'py-1 ') + className}>
    <PersonIdentity {...identity} />
    {children && <div className="ms-auto flex flex-wrap items-center gap-1.5 [&>small]:text-[11px] [&>small]:text-(--muted)">{children}</div>}
  </Element>
}

export function MemberList({ members, avatarSize }: {
  members: (IdentityProps['person'] & { id: string })[]
  avatarSize?: IdentityProps['avatarSize']
}) {
  return <ul className="flex list-none flex-col gap-1.5">
    {members.map(person => <li key={person.id} className="flex min-w-0 items-center gap-1.5 text-xs">
      <PersonIdentity person={person} avatarSize={avatarSize} />
    </li>)}
  </ul>
}
