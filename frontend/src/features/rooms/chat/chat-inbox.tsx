import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveRoomList } from '../use-live-room-list'
import { WindowContent, WindowHeader } from '../../../components/ui/window'
import { ChatSettingsDialog } from './chat-settings-dialog'
import { GroupSettings, type RoomChanges } from '../group-settings'
import { ChatWallpaperPicker, useChatWallpaper } from './chat-wallpaper'
import { PersonRowsSkeleton } from '../../../components/ui/person-rows-skeleton'
import { Feedback } from '../../../components/ui/feedback'
import { ScreeningButton } from '../screening-button'
import { ConversationFilters, ConversationRow, type ConversationFilter } from './conversation-controls'
import { useScreeningPresence } from '../use-screening-presence'
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react'
import { Button } from '../../../components/ui/button'
import { toast } from '../../../components/ui/toast'
import { AltArrowLeftIcon, SettingsIcon } from '@solar-icons/react/linear'
import { cinemaSearchKey, formatCount } from '../../cinema/cinema-data'
import { contactsQuery } from '../../friends/use-friends'
import type { Person } from '../../friends/friends-schema'
import type { LiveRoom } from '../live-api'
import type { ScreeningAction } from '../screening-intent'
import { Avatar } from '../../../components/ui/avatar'
import { ChatPane } from './chat-pane'
import { useRoomChat, type DraftSessions } from './room-chat'
import './chat-inbox.css'

export type Conversation = { kind: 'group'; room: LiveRoom } | { kind: 'direct'; person: Person }

function conversationId(conversation: Conversation) {
  return conversation.kind === 'group' ? 'group:' + conversation.room.id : 'direct:' + conversation.person.id
}

function InboxThread({ drafts, conversation, userId, onBack, onScreening, onSaved, onRemoved, settingsOpen, setSettingsOpen }: {
  drafts: DraftSessions
  conversation: Conversation
  userId?: string
  onBack: () => void
  onSaved: (id: string, changes: RoomChanges) => void
  onRemoved: (id: string, outcome: 'left' | 'deleted') => void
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

  const reportDeletion = useEffectEvent((id: string) => onRemoved(id, 'deleted'))
  useEffect(() => {
    if (room && chat.deleted) reportDeletion(room.id)
  }, [room && room.id, chat.deleted])

  return <section className="chat-inbox-thread" style={{'--chat-art': wallpaper.image} as CSSProperties} aria-label={name + (room ? ' group chat' : ' conversation')}>
    <WindowHeader className="chat-inbox-header" data-group={room ? '' : undefined}>
      <Button variant="ghost" iconOnly size="touch" className="chat-inbox-back" aria-label="Back to conversations"
        onClick={onBack}><AltArrowLeftIcon size={20} aria-hidden="true" /></Button>
      {conversation.kind === 'group' ? <>
        <h2 className="min-w-0 flex-1" aria-label={name}>
          <Button ref={trigger} variant="unstyled" size="touch" className="chat-inbox-group-trigger" aria-label={'Open group settings for ' + name}
            aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={() => openSettings(true)}>
            <Avatar size="compact" name={name} src={conversation.room.portrait} group colorKey={conversation.room.id} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{name}</span>
              <span className="block truncate text-xs text-(--muted)">Group chat</span>
            </span>
          </Button>
        </h2>
        <ScreeningButton live={live} canStart={conversation.room.role !== 'member'} size="touch"
          onClick={() => onScreening(conversation.room.id, live ? 'join' : 'start')} />
      </> : <>
        <Avatar variant="message" name={name} colorKey={conversation.person.id} src={conversation.person.portrait} />
        <div className="min-w-0 flex-1"><h2 className="truncate text-sm">{name}</h2>
          <p className="truncate text-xs text-(--muted)">Direct message</p>
        </div>
        <Button ref={trigger} variant="ghost" iconOnly size="touch" className="chat-settings-button" aria-label="Chat settings"
          aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={() => openSettings(true)}><SettingsIcon size={19}/></Button>
      </>}
    </WindowHeader>
    <ChatPane chat={chat} compact ownUserId={userId} />
    <ChatSettingsDialog title={subpage === 'invite' ? 'Invite friends' : room && !subpage ? 'Group settings' : 'Chat background'} open={settingsOpen}
      onOpenChange={openSettings} trigger={trigger} compactGroup={Boolean(room && !subpage)} onBack={subpage && room ? () => setSubpage(undefined) : undefined}>
      {settingsOpen && (room && subpage !== 'wallpaper'
        ? <GroupSettings room={room} userId={userId} onSaved={onSaved} onRemoved={onRemoved} inviting={subpage === 'invite'} onInvite={() => setSubpage('invite')}
            background={{ image: wallpaper.image, open: () => setSubpage('wallpaper') }} />
        : <ChatWallpaperPicker wallpaper={wallpaper}/>)}
    </ChatSettingsDialog>
  </section>
}

export function ChatInbox({ unread, selected, select, openContacts, contactsOpen, onScreening, onRoomRemoved, settingsOpen, setSettingsOpen, userId }: {
  unread?: Map<string, number>
  selected?: Conversation
  select: Dispatch<SetStateAction<Conversation | undefined>>
  onRoomRemoved: (id: string) => void
  openContacts: () => void
  contactsOpen: boolean
  settingsOpen: boolean
  setSettingsOpen: (open: boolean) => void
  onScreening: (id: string, action: ScreeningAction) => void
  userId?: string
}) {
  const [drafts] = useState<DraftSessions>(() => new Map())
  const client = useQueryClient()
  const { rooms, setRooms, failed: roomsFailed, reload } = useLiveRoomList(!contactsOpen, false)
  const { data: contacts, isError: friendsFailed, refetch } = useQuery({ ...contactsQuery, enabled: !contactsOpen })
  const friends = contacts && contacts.friends
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ConversationFilter>('all')
  const lastRemoved = useRef<string>(undefined)
  const activeConversation = useRef(selected)
  const conversationsRegion = useRef<HTMLElement>(null)
  useEffect(() => {
    activeConversation.current = selected
    if (selected && selected.kind === 'group' && lastRemoved.current === selected.room.id) lastRemoved.current = undefined
  }, [selected])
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
    <aside ref={conversationsRegion} tabIndex={-1} className="chat-inbox-list" aria-label="Conversations">
      <ConversationFilters query={query} onSearch={setQuery} filter={filter} onFilter={setFilter}
        onFindFriends={openContacts} />
      <WindowContent padded={false} className="chat-inbox-entries">
        {shown.map(conversation => {
          const name = conversation.kind === 'group' ? conversation.room.name : conversation.person.name
          const id = conversationId(conversation)
          const draft = drafts.get(id)
          return <ConversationRow key={id} name={name} selected={Boolean(selected && conversationId(selected) === id)}
            metadata={<>{(!selected || conversationId(selected) !== id) && draft && draft.snapshot().draft && <small>Draft</small>}
              {unread && unread.has(id) && <span className="text-xs tabular-nums">{unread.get(id)} unread</span>}</>}
            onSelect={() => select(conversation)}
            avatar={<Avatar variant={conversation.kind === 'direct' ? 'message' : 'round'} name={name} src={conversation.kind === 'direct' ? conversation.person.portrait : conversation.room.portrait} group={conversation.kind === 'group'} colorKey={conversation.kind === 'group' ? conversation.room.id : conversation.person.id} />}
            description={conversation.kind === 'direct' ? 'Direct message' : conversation.room.memberCount === undefined
              ? 'Group chat' : formatCount(conversation.room.memberCount, 'member', 'members')} />
        })}
        {pending && <PersonRowsSkeleton label="Loading conversations…" className="px-2.5" detail count={shown.length ? 2 : 5} />}
        {failed && <div className="chat-inbox-empty"><Feedback tone="error" onRetry={() => {
          if (roomsFailed) reload()
          if (friendsFailed) void refetch()
        }}>Some conversations couldn’t load.</Feedback></div>}
        {!pending && !failed && !shown.length && <Feedback size="empty" className="text-(--muted)">
          {term ? 'No matching conversations.' : 'No conversations here yet.'}
        </Feedback>}
      </WindowContent>
    </aside>
    {selected ? <InboxThread drafts={drafts} key={conversationId(selected)} conversation={selected} userId={userId} settingsOpen={settingsOpen} setSettingsOpen={setSettingsOpen}
      onRemoved={(id, outcome) => {
        if (lastRemoved.current === id) return
        drafts.delete('group:' + id)
        lastRemoved.current = id
        setRooms(current => (current ?? []).filter(entry => entry.id !== id))
        if (activeConversation.current && activeConversation.current.kind === 'group' && activeConversation.current.room.id === id) {
          setSettingsOpen(false)
          select(undefined)
          requestAnimationFrame(() => { if (conversationsRegion.current) conversationsRegion.current.focus() })
        }
        client.removeQueries({ queryKey: ['room', id] })
        reload()
        onRoomRemoved(id)
        toast.success(outcome === 'deleted' ? 'Group deleted.' : 'You left the group.')
      }}
      onSaved={(id, changes) => {
        setRooms(current => current && current.map(entry => entry.id === id ? { ...entry, ...changes } : entry))
        select(current => current && current.kind === 'group' && current.room.id === id
          ? { ...current, room: { ...current.room, ...changes } } : current)
      }} onBack={() => select(undefined)} onScreening={onScreening} />
      : <div className="chat-inbox-placeholder">Choose a conversation</div>}
  </section>
}
