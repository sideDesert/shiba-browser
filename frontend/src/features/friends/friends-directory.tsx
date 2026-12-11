import type { ReactNode } from 'react'
import { UsersGroupRoundedIcon, LetterIcon } from '@solar-icons/react/linear'
import { UsersGroupRoundedIcon as FriendsSelected, LetterIcon as RequestsSelected } from '@solar-icons/react/bold'
import { CopyCodeButton } from '../../components/ui/copy-code-button'
import { SectionLayout } from '../../components/ui/section-layout'
import './friends-directory.css'

const sections = [
  { page: 'Friends', icon: UsersGroupRoundedIcon, selected: FriendsSelected },
  { page: 'Requests', icon: LetterIcon, selected: RequestsSelected },
] as const

export type FriendsSection = (typeof sections)[number]['page']

export function FriendsHeading({ userId }: { userId?: number }) {
  return <div className="friends-heading mb-4 flex flex-wrap items-center gap-2">
    <h2>Friends</h2>
    {!!userId && <div className="ms-auto flex flex-wrap items-center justify-end gap-2 text-xs">
      <span className="text-(--muted)">Your ID</span>
      <span className="font-semibold tabular-nums select-text">#{userId}</span>
      <CopyCodeButton variant="friend-id" value={'#' + userId} />
    </div>}
  </div>
}

export function FriendsDirectory({ section, select, incoming, children }: {
  section: FriendsSection; select: (page: FriendsSection) => void; incoming: number; children: ReactNode
}) {
  const items = sections.map(({ page, icon, selected }) => {
    const Icon = section === page ? selected : icon
    return { value: page, icon: <Icon size={16} aria-hidden="true" />,
      detail: page === 'Requests' && incoming > 0 && <span>{incoming}</span> }
  })
  return <SectionLayout label="People sections" className="people-settings" items={items} value={section} onSelect={select}>
    {children}
  </SectionLayout>
}
