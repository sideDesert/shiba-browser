import { ChatSettingsDialog } from './chat-settings-dialog'
import { GroupSettings, type RoomChanges } from '../group-settings'
import { ChatWallpaperPicker, useChatWallpaper } from './chat-wallpaper'
import { PersonRowsSkeleton } from '../../../components/ui/person-rows-skeleton'
import { Feedback } from '../../../components/ui/feedback'
import { ScreeningButton } from '../screening-button'
import { ConversationFilters, ConversationRow, type ConversationFilter } from './conversation-controls'
import { useScreeningPresence } from '../use-screening-presence'
import { useEffect, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react'
import { Button } from '../../../components/ui/button'
import { IconTooltipButton } from '../../../components/ui/icon-tooltip-button'
import { UserPlusIcon } from '@solar-icons/react/linear'
import { AltArrowLeftIcon, SettingsIcon } from '@solar-icons/react/linear'
import { cinemaSearchKey, formatCount } from '../../cinema/cinema-data'
import { friendsApi } from '../../friends/friends-api'
import type { Person } from '../../friends/friends-schema'
import { liveApi, type LiveRoom } from '../live-api'
import type { ScreeningAction } from '../screening-intent'
import { Avatar } from '../../../components/ui/avatar'
import { ChatPane } from './chat-pane'
import { useRoomChat, type DraftSessions } from './room-chat'
import './chat-inbox.css'

export type Conversation = { kind: 'group'; room: LiveRoom } | { kind: 'direct'; person: Person }

function conversationId(conversation: Conversation) {
  return conversation.kind === 'group' ? 'group:' + conversation.room.id : 'direct:' + conversation.person.id
}

function InboxThread({ drafts, conversation, userId, onBack, onScreening, onSaved, settingsOpen, setSettingsOpen }: {
  drafts: DraftSessions
  conversation: Conversation
  userId?: string
  onBack: () => void
  onSaved: (id: string, changes: RoomChanges) => void
  settingsOpen: boolean
  setSettingsOpen: (open: boolean) => void
  onScreening: (id: string, action: ScreeningAction) => void
}) {
  const room = conversation.kind === 'group' ? conversation.room : undefined
  const name = conversation.kind === 'group' ? conversation.room.name : conversation.person.name
  const [source] = useState(() => conversation.kind === 'group' ? conversation.room.id : { peerId: conversation.person.id })
  const chat = useRoomChat(source, drafts)
  const live = useScreeningPresence(room)
  const wallpaper = useChatWallpaper(conversationId(conversation), userId)
  const trigger = useRef<HTMLButtonElement>(null)
  const [subpage, setSubpage] = useState<'wallpaper' | 'invite'>()
  function openSettings(open: boolean) {
    setSubpage(undefined)
    setSettingsOpen(open)
  }

  return <section className="chat-inbox-thread" style={{'--chat-art': wallpaper.image} as CSSProperties} aria-label={name + (room ? ' group chat' : ' conversation')}>
    <header className="chat-inbox-header" data-group={room ? '' : undefined}>
      <Button variant="ghost" iconOnly className="chat-inbox-back" aria-label="Back to conversations"
        onClick={onBack}><AltArrowLeftIcon size={20} aria-hidden="true" /></Button>
      {conversation.kind === 'group' ? <>
        <h2 className="min-w-0 flex-1" aria-label={name}>
          <Button ref={trigger} variant="unstyled" className="chat-inbox-group-trigger" aria-label={'Open group settings for ' + name}
            aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={() => openSettings(true)}>
            <Avatar name={name} src={conversation.room.portrait} group colorKey={conversation.room.id} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{name}</span>
              <span className="block truncate text-xs text-(--muted)">Group chat</span>
            </span>
          </Button>
        </h2>
        {room && (live || (live === false && room.role !== 'member')) && <ScreeningButton live={Boolean(live)} size="toolbar" onClick={() => onScreening(room.id, live ? 'join' : 'start')} />}
      </> : <>
        <Avatar name={name} src={conversation.person.portrait} />
        <div className="min-w-0 flex-1"><h2 className="truncate text-sm">{name}</h2>
          <p className="truncate text-xs text-[var(--muted)]">Direct message</p>
        </div>
        <Button ref={trigger} variant="ghost" className="chat-settings-button" iconOnly aria-label="Chat settings"
          aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={() => openSettings(true)}><SettingsIcon size={19}/></Button>
      </>}
    </header>
    <ChatPane chat={chat} compact ownUserId={userId} />
    <ChatSettingsDialog title={room ? 'Group settings' : 'Chat settings'} open={settingsOpen}
      onOpenChange={openSettings} trigger={trigger} onBack={subpage && room ? () => setSubpage(undefined) : undefined}>
      {settingsOpen && (room && subpage !== 'wallpaper'
        ? <GroupSettings room={room} onSaved={onSaved} inviting={subpage === 'invite'} onInvite={() => setSubpage('invite')}
            background={{ image: wallpaper.image, open: () => setSubpage('wallpaper') }} />
        : <ChatWallpaperPicker wallpaper={wallpaper}/>)}
    </ChatSettingsDialog>
  </section>
}

export function ChatInbox({ selected, select, openContacts, contactsOpen, onScreening, settingsOpen, setSettingsOpen, userId }: {
  selected?: Conversation
  select: Dispatch<SetStateAction<Conversation | undefined>>
  openContacts: () => void
  contactsOpen: boolean
  settingsOpen: boolean
  setSettingsOpen: (open: boolean) => void
  onScreening: (id: string, action: ScreeningAction) => void
  userId?: string
}) {
  const [drafts] = useState<DraftSessions>(() => new Map())
  const [rooms, setRooms] = useState<LiveRoom[]>()
  const [friends, setFriends] = useState<Person[]>()
  const [roomsFailed, setRoomsFailed] = useState(false)
  const [friendsFailed, setFriendsFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ConversationFilter>('all')
  useEffect(() => {
    if (contactsOpen) return
    const request = new AbortController()
    liveApi.listRooms(request.signal).then(result => {
      if (!request.signal.aborted) { setRooms(result); setRoomsFailed(false) }
    }).catch(() => { if (!request.signal.aborted) setRoomsFailed(true) })
    friendsApi.list(request.signal).then(contacts => {
      if (!request.signal.aborted) { setFriends(contacts.friends); setFriendsFailed(false) }
    }).catch(() => { if (!request.signal.aborted) setFriendsFailed(true) })
    return () => request.abort()
  }, [attempt, contactsOpen])

  const groupRooms = (rooms ?? []).map(room => selected && selected.kind === 'group' && selected.room.id === room.id ? selected.room : room)
  const availableRooms = selected && selected.kind === 'group' && !groupRooms.some(room => room.id === selected.room.id)
    ? [...groupRooms, selected.room] : groupRooms
  const conversations: Conversation[] = [
    ...availableRooms.map(room => ({ kind: 'group' as const, room })),
    ...(friends ?? []).map(person => ({ kind: 'direct' as const, person })),
  ]
  const term = cinemaSearchKey(query)
  const shown = conversations.filter(conversation => (filter === 'all' || filter === conversation.kind) &&
    cinemaSearchKey(conversation.kind === 'group' ? conversation.room.name : conversation.person.name).includes(term))
  const pending = (filter !== 'direct' && !rooms && !roomsFailed) || (filter !== 'group' && !friends && !friendsFailed)
  const failed = (filter !== 'direct' && roomsFailed) || (filter !== 'group' && friendsFailed)
  return <section className="chat-inbox" data-selected={selected ? '' : undefined} aria-label="Chat inbox">
    <aside className="chat-inbox-list" aria-label="Conversations">
      <ConversationFilters query={query} onSearch={setQuery} filter={filter} onFilter={setFilter}
        action={<IconTooltipButton aria-label="Find friends" variant="secondary" size="toolbar" onClick={openContacts}>
          <UserPlusIcon size={18} aria-hidden="true" />
        </IconTooltipButton>} />
      <div className="chat-inbox-entries">
        {shown.map(conversation => {
          const name = conversation.kind === 'group' ? conversation.room.name : conversation.person.name
          const id = conversationId(conversation)
          return <ConversationRow key={id} metadata={(!selected || conversationId(selected) !== id) && drafts.get(id)?.snapshot().draft && <small>Draft</small>} name={name} selected={Boolean(selected && conversationId(selected) === id)}
            onSelect={() => select(conversation)}
            avatar={<Avatar name={name} src={conversation.kind === 'direct' ? conversation.person.portrait : conversation.room.portrait} group={conversation.kind === 'group'} colorKey={conversation.kind === 'group' ? conversation.room.id : undefined} />}
            description={conversation.kind === 'direct' ? 'Direct message' : conversation.room.memberCount === undefined
              ? 'Group chat' : formatCount(conversation.room.memberCount, 'member', 'members')} />
        })}
        {pending && <PersonRowsSkeleton label="Loading conversations…" className="px-2.5" detail count={shown.length ? 2 : 5} />}
        {failed && <div className="chat-inbox-empty"><Feedback tone="error" onRetry={() => {
          setRoomsFailed(false)
          setFriendsFailed(false)
          setAttempt(value => value + 1)
        }}>Some conversations couldn’t load.</Feedback></div>}
        {!pending && !failed && !shown.length && <Feedback className="chat-inbox-empty">
          {term ? 'No matching conversations.' : 'No conversations here yet.'}
        </Feedback>}
      </div>
    </aside>
    {selected ? <InboxThread drafts={drafts} key={conversationId(selected)} conversation={selected} userId={userId} settingsOpen={settingsOpen} setSettingsOpen={setSettingsOpen}
      onSaved={(id, changes) => {
        setRooms(current => current && current.map(entry => entry.id === id ? { ...entry, ...changes } : entry))
        select(current => current && current.kind === 'group' && current.room.id === id
          ? { ...current, room: { ...current.room, ...changes } } : current)
      }} onBack={() => select(undefined)} onScreening={onScreening} />
      : <div className="chat-inbox-placeholder">Choose a conversation</div>}
  </section>
}
