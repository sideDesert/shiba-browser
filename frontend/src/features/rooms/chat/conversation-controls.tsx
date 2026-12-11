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
  action?: ReactNode
}

export function ConversationFilters({ query, onSearch, filter, onFilter, searchRef, action }: FiltersProps) {
  return <div className="chat-inbox-toolbar">
    <SearchField ref={searchRef} aria-label="Search conversations" value={query} onValueChange={onSearch} />
    <Toolbar className="chat-inbox-filters">
      <SegmentedControl aria-label="Conversation type" value={filter} onValueChange={next => {
        if (next === 'all' || next === 'direct' || next === 'group') onFilter(next)
      }}>
        <SegmentedControlItem value="all">All</SegmentedControlItem>
        <SegmentedControlItem value="direct">Direct</SegmentedControlItem>
        <SegmentedControlItem value="group">Groups</SegmentedControlItem>
      </SegmentedControl>
      {action}
    </Toolbar>
  </div>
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
  return <Button variant="unstyled" className="chat-inbox-entry" aria-label={name} aria-pressed={selected} onClick={onSelect}>
    {avatar}<span className="conversation-summary"><span>{name}</span><small>{description}</small></span>{metadata}
  </Button>
}
