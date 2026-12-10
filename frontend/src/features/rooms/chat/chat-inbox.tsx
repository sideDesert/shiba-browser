import { useEffect, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { AltArrowLeftIcon, ClapperboardIcon } from '@solar-icons/react/linear'
import { IconTooltipButton } from '../../../shared/ui/icon-tooltip-button'
import { SearchField } from '../../../shared/ui/search-field'
import { SegmentedControl, SegmentedControlItem } from '../../../shared/ui/segmented-control'
import { cinemaSearchKey, formatCount } from '../../cinema/cinema-data'
import { friendsApi } from '../../friends/friends-api'
import type { Person } from '../../friends/friends-schema'
import { liveApi, type LiveRoom } from '../live-api'
import type { ScreeningAction } from '../screening-intent'
import { ConversationAvatar } from './conversation-avatar'
import { ChatPane } from './chat-pane'
import { useRoomChat } from './room-chat'
import './chat-inbox.css'

export type Conversation = { kind: 'group'; room: LiveRoom } | { kind: 'direct'; person: Person }

function conversationId(conversation: Conversation) {
  return conversation.kind === 'group' ? 'group:' + conversation.room.id : 'direct:' + conversation.person.id
}

function InboxThread({ conversation, userId, onBack, onScreening }: {
  conversation: Conversation
  userId?: string
  onBack: () => void
  onScreening: (id: string, action: ScreeningAction) => void
}) {
  const room = conversation.kind === 'group' ? conversation.room : undefined
  const name = conversation.kind === 'group' ? conversation.room.name : conversation.person.name
  const [source] = useState(() => conversation.kind === 'group' ? conversation.room.id : { peerId: conversation.person.id })
  const chat = useRoomChat(source)
  const [live, setLive] = useState(room && room.screeningViewers !== undefined)
  useEffect(() => {
    if (!room) return
    const request = new AbortController()
    function refresh() {
      if (!room || document.hidden) return
      void liveApi.activeCall(room.id, request.signal).then(callId => {
        if (!request.signal.aborted) setLive(Boolean(callId))
      }).catch(() => {})
    }
    refresh()
    const interval = window.setInterval(refresh, 8000)
    return () => { request.abort(); window.clearInterval(interval) }
  }, [room])

  return <section className="chat-inbox-thread" aria-label={name + (room ? ' group chat' : ' conversation')}>
    <header className="chat-inbox-header">
      <IconTooltipButton data-variant="ghost" className="shiba-button shiba-icon-button chat-inbox-back" aria-label="Back to conversations"
        tooltipSide="bottom" onClick={onBack}><AltArrowLeftIcon size={16} aria-hidden="true" /></IconTooltipButton>
      <ConversationAvatar name={name} portrait={conversation.kind === 'direct' ? conversation.person.portrait : undefined} />
      <div className="min-w-0 flex-1"><h2 className="truncate text-sm">{name}</h2>
        <p className="truncate text-xs text-[var(--muted)]">{room ? 'Group chat' : 'Direct message'}</p>
      </div>
      {room && (live || room.role === 'master') && <Button className="shiba-button" onClick={() => onScreening(room.id, live ? 'join' : 'start')}>
        <ClapperboardIcon size={15} aria-hidden="true" />{live ? 'Join screening' : 'Start screening'}
      </Button>}
    </header>
    <ChatPane chat={chat} compact ownUserId={userId} />
  </section>
}

export function ChatInbox({ selected, select, openContacts, contactsOpen, onScreening, userId }: {
  selected?: Conversation
  select: (conversation?: Conversation) => void
  openContacts: () => void
  contactsOpen: boolean
  onScreening: (id: string, action: ScreeningAction) => void
  userId?: string
}) {
  const [rooms, setRooms] = useState<LiveRoom[]>()
  const [friends, setFriends] = useState<Person[]>()
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  useEffect(() => {
    if (contactsOpen) return
    const request = new AbortController()
    const fail = () => { if (!request.signal.aborted) setError(true) }
    liveApi.listRooms(request.signal).then(setRooms).catch(fail)
    friendsApi.list(request.signal).then(contacts => setFriends(contacts.friends)).catch(fail)
    return () => request.abort()
  }, [attempt, contactsOpen])

  const groupRooms = rooms ?? []
  const availableRooms = selected && selected.kind === 'group' && !groupRooms.some(room => room.id === selected.room.id)
    ? [...groupRooms, selected.room] : groupRooms
  const conversations: Conversation[] = [
    ...availableRooms.map(room => ({ kind: 'group' as const, room })),
    ...(friends ?? []).map(person => ({ kind: 'direct' as const, person })),
  ]
  const term = cinemaSearchKey(query)
  const shown = conversations.filter(conversation => (filter === 'all' || filter === conversation.kind) &&
    cinemaSearchKey(conversation.kind === 'group' ? conversation.room.name : conversation.person.name).includes(term))
  return <section className="chat-inbox" data-selected={selected ? '' : undefined} aria-label="Chat inbox">
    <aside className="chat-inbox-list" aria-label="Conversations">
      <div className="chat-inbox-toolbar">
        <SearchField aria-label="Search conversations" placeholder="Search conversations" value={query} onValueChange={setQuery} />
        <div className="chat-inbox-filters shiba-toolbar">
          <SegmentedControl value={filter} onValueChange={next => { if (next) setFilter(next) }} aria-label="Conversation type">
            <SegmentedControlItem value="all">All</SegmentedControlItem>
            <SegmentedControlItem value="direct">Direct</SegmentedControlItem>
            <SegmentedControlItem value="group">Groups</SegmentedControlItem>
          </SegmentedControl>
          <Button className="shiba-button" onClick={openContacts}>Contacts</Button>
        </div>
      </div>
      <div className="chat-inbox-entries">
        {shown.map(conversation => {
          const name = conversation.kind === 'group' ? conversation.room.name : conversation.person.name
          const id = conversationId(conversation)
          return <Button key={id} className="chat-inbox-entry" aria-label={name} aria-pressed={Boolean(selected && conversationId(selected) === id)}
            onClick={() => select(conversation)}>
            <ConversationAvatar name={name} portrait={conversation.kind === 'direct' ? conversation.person.portrait : undefined} />
            <span><span>{name}</span><small>{conversation.kind === 'direct' ? 'Direct message'
              : conversation.room.memberCount === undefined ? 'Group chat' : formatCount(conversation.room.memberCount, 'member', 'members')}</small></span>
          </Button>
        })}
        {error ? <div className="chat-inbox-empty"><p role="alert">Some conversations couldn’t load.</p>
          <Button className="shiba-button" onClick={() => { setError(false); setAttempt(attempt + 1) }}>Retry</Button>
        </div> : !shown.length && <p className="chat-inbox-empty" role="status">
          {!rooms || !friends ? 'Loading conversations…' : term ? 'No matching conversations.' : 'No conversations here yet.'}
        </p>}
      </div>
    </aside>
    {selected ? <InboxThread key={conversationId(selected)} conversation={selected} userId={userId} onBack={() => select(undefined)} onScreening={onScreening} />
      : <div className="chat-inbox-placeholder">Choose a conversation</div>}
  </section>
}
