import { CountBadge } from '../../components/ui/count-badge'
import { WindowContent, WindowHeader } from '../../components/ui/window'
import type { ReactNode } from 'react'
import { UsersGroupRoundedIcon, LetterIcon } from '@solar-icons/react/linear'
import { ReferenceID } from '../../components/ui/reference-id'
import { SectionLayout } from '../../components/ui/section-layout'
import './friends-directory.css'

const sections = [
  { page: 'Friends', icon: UsersGroupRoundedIcon },
  { page: 'Requests', icon: LetterIcon },
] as const

export type FriendsSection = (typeof sections)[number]['page']

export function FriendsHeading({ userId }: { userId?: number }) {
  return <div className="friends-heading flex flex-wrap items-center gap-2">
    <h2>Friends</h2>
    {!!userId && <ReferenceID className="ms-auto" label="Your ID" copyLabel="User ID" value={'#' + userId} />}
  </div>
}

export function FriendsDirectory({ mobile, section, select, incoming, userId, children }: {
  mobile?: boolean; section: FriendsSection; select: (page: FriendsSection) => void; incoming: number; userId?: number; children: ReactNode
}) {
  const items = sections.map(({ page, icon: Icon }) => ({
    value: page, icon: <Icon size={16} aria-hidden="true" />,
    detail: page === 'Requests' && <CountBadge count={incoming} />,
  }))
  return <SectionLayout mobile={mobile} label="People sections" className="people-settings" items={items} value={section} onSelect={select}>
    <WindowHeader>{section === 'Friends' ? <FriendsHeading userId={userId} /> : <h2>{section}</h2>}</WindowHeader>
    <WindowContent>{children}</WindowContent>
  </SectionLayout>
}
