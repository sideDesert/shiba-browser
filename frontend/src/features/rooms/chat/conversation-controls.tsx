import { ChatRoundDotsIcon, UserPlusIcon, UserRoundedIcon, UsersGroupRoundedIcon } from '@solar-icons/react/linear'
import { IconTooltipButton } from '../../../components/ui/icon-tooltip-button'
import { WindowHeader } from '../../../components/ui/window'
import { Toolbar } from '../../../components/ui/toolbar'
import type { ReactNode, Ref } from 'react'
import { Button } from '../../../components/ui/button'
import { SearchField } from '../../../components/ui/search-field'
import { SegmentedControl, SegmentedControlItem } from '../../../components/ui/segmented-control'
import './conversation-controls.css'

export type ConversationFilter = 'all' | 'direct' | 'group'

type FiltersProps = {
  query: string
  onSearch: (query: string) => void
  filter: ConversationFilter
  onFilter: (filter: ConversationFilter) => void
  searchRef?: Ref<HTMLInputElement>
  onFindFriends: () => void
}

export function ConversationFilters({ query, onSearch, filter, onFilter, searchRef, onFindFriends }: FiltersProps) {
  return <WindowHeader className="chat-inbox-toolbar">
    <SearchField size="large" ref={searchRef} aria-label="Search conversations" value={query} onValueChange={onSearch} />
    <Toolbar size="filters" className="chat-inbox-filters">
      <SegmentedControl variant="filters" aria-label="Conversation type" value={filter} onValueChange={next => {
        if (next === 'all' || next === 'direct' || next === 'group') onFilter(next)
      }}>
        <SegmentedControlItem value="all"><ChatRoundDotsIcon size={15} aria-hidden="true" />All</SegmentedControlItem>
        <SegmentedControlItem value="direct"><UserRoundedIcon size={15} aria-hidden="true" />Direct</SegmentedControlItem>
        <SegmentedControlItem value="group"><UsersGroupRoundedIcon size={15} aria-hidden="true" />Groups</SegmentedControlItem>
      </SegmentedControl>
      <IconTooltipButton aria-label="Find friends" size="toolbar" variant="secondary" onClick={onFindFriends}>
        <UserPlusIcon size={19} viewBox="1 0 24 24" aria-hidden="true" />
      </IconTooltipButton>
    </Toolbar>
  </WindowHeader>
}

type ConversationRowProps = {
  name: string
  avatar: ReactNode
  description?: string
  metadata?: ReactNode
  selected: boolean
  onSelect: () => void
}

export function ConversationRow({ name, avatar, description, metadata, selected, onSelect }: ConversationRowProps) {
  return <Button variant="unstyled" size="conversation" className="chat-inbox-entry" aria-label={name} aria-pressed={selected} onClick={onSelect}>
    {avatar}<span className="conversation-summary"><span>{name}</span><small>{description}</small></span>{metadata}
  </Button>
}
