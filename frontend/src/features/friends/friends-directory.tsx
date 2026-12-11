import type { ReactNode } from 'react'
import { UsersGroupRoundedIcon, LetterIcon } from '@solar-icons/react/linear'
import { UsersGroupRoundedIcon as FriendsSelected, LetterIcon as RequestsSelected } from '@solar-icons/react/bold'
import { SectionLayout } from '../../components/ui/section-layout'
import './friends-directory.css'

const sections = [
  { page: 'Friends', icon: UsersGroupRoundedIcon, selected: FriendsSelected },
  { page: 'Requests', icon: LetterIcon, selected: RequestsSelected },
] as const

export type FriendsSection = (typeof sections)[number]['page']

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
