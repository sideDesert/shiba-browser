import { WindowContent, WindowHeader } from '../../../components/ui/window'
import { ChatSettingsDialog } from '../../rooms/chat/chat-settings-dialog'
import { ChatMessage } from '../../../components/ui/chat-message'
import { ChatWallpaperPicker, useChatWallpaper } from '../../rooms/chat/chat-wallpaper'
import { MessageComposer, MessageLog } from '../../../components/ui/message-composer'
import { ScreeningButton } from '../../rooms/screening-button'
import { ConversationFilters, ConversationRow, type ConversationFilter } from '../../rooms/chat/conversation-controls'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/button'
import { AltArrowLeftIcon } from '@solar-icons/react/linear'
import { IconTooltipButton } from '../../../components/ui/icon-tooltip-button'
import { cinemaSearchKey } from '../../cinema/cinema-data'
import { sampleRooms, type PreviewRoom } from '../cinema/cinema-data'
import { SettingsIcon } from '@solar-icons/react/linear'
import { Pane } from '../people/views'
import { usePeople, type Model } from '../people/model'
import '../people/people.css'
import { Avatar } from './app-concept'

type Thread = { id: string; name: string; group?: boolean; portrait?: string; people: string; unread: number }
type Message = { author: string; text: string; time: string; id: string; own?: boolean }
const conversations: Thread[] = [
  { id: 'maya', name: 'Maya', portrait: 'maya', people: 'Direct message', unread: 2 },
  { id: 'film-club', name: 'Film Club', group: true, people: 'Maya, Jordan, Leena, and 3 more', unread: 3 },
  { id: 'jordan', name: 'Jordan', portrait: 'jordan', people: 'Direct message', unread: 0 },
  { id: 'animation', name: 'Animation Club', group: true, people: 'Nina, Maya, and 4 more', unread: 1 },
  { id: 'nina', name: 'Nina', portrait: 'nina', people: 'Direct message', unread: 0 },
  { id: 'after-hours', name: 'After Hours', group: true, people: 'Jordan, Leena, and 2 more', unread: 0 },
]
const seed: Record<string, Message[]> = {
  maya: [
    { author: 'Maya', text: 'Found the short with the fishing boats. It’s only twelve minutes.', time: '7:32 PM', id: 'maya-1' },
    { author: 'You', text: 'The one where the sun barely moves the whole time?', time: '7:34 PM', id: 'maya-2', own: true },
    { author: 'Maya', text: 'That’s the one. I’m making tea first, then I’m game.', time: '7:35 PM', id: 'maya-3' },
  ],
  'film-club': [
    { author: 'Jordan', text: 'I’ll bring the subtitles this time.', time: '7:28 PM', id: 'film-1' },
    { author: 'Leena', text: 'Perfect. Can we save the discussion until after the credits?', time: '7:29 PM', id: 'film-2' },
    { author: 'Maya', text: 'Doors are open in ten.', time: '7:31 PM', id: 'film-3' },
  ],
  jordan: [{ author: 'Jordan', text: 'Sent you the festival programme earlier.', time: '6:12 PM', id: 'jordan-1' }],
  animation: [{ author: 'Nina', text: 'I added two more hand-drawn shorts to the list.', time: '5:08 PM', id: 'animation-1' }],
  nina: [{ author: 'Nina', text: 'Are you free on Sunday afternoon?', time: '4:22 PM', id: 'nina-1' }],
  'after-hours': [{ author: 'Leena', text: 'Let’s do another late screening next Friday.', time: '1:06 PM', id: 'after-hours-1' }],
}

export function ChatConcept({ variant, onScreening }: { variant: 'inbox' | 'queue' | 'compact'; onScreening: (room: PreviewRoom) => void }) {
  const film = usePeople('Group settings', 'Film Club', ['maya', 'jordan', 'leena', 'theo', 'elliot'])
  const animation = usePeople('Group settings', 'Animation Club', ['nina', 'maya', 'theo', 'elliot', 'imani'])
  const afterHours = usePeople('Group settings', 'After Hours', ['jordan', 'leena', 'theo'])
  const groups: Record<string, Model | undefined> = { 'film-club': film, animation, 'after-hours': afterHours }
  const [active, setActive] = useState(conversations[1])
  const group = groups[active.id]
  const [panel, setPanel] = useState<'group' | 'wallpaper'>()
  const wallpaper = useChatWallpaper(active.id, 'playground')
  const trigger = useRef<HTMLButtonElement>(null)
  const [openThread, setOpenThread] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ConversationFilter>('all')
  const [messages, setMessages] = useState(seed)
  const [read, setRead] = useState<string[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const log = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const draft = drafts[active.id] ?? ''
  const room = active.group && sampleRooms.find(room => room.id === active.id)
  const threadMessages = messages[active.id] ?? []
  const visible = conversations.filter(thread =>
    (filter === 'all' || Boolean(thread.group) === (filter === 'group')) &&
    cinemaSearchKey((groups[thread.id] ?? thread).name).includes(cinemaSearchKey(query)))

  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight }, [threadMessages, openThread])

  function select(thread: Thread) {
    setPanel(undefined)
    setActive(thread)
    setOpenThread(true)
    setRead(current => current.includes(thread.id) ? current : [...current, thread.id])
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = draft.trim()
    if (!text) return
    const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date())
    setMessages(current => ({ ...current, [active.id]: [...current[active.id], { id: crypto.randomUUID(), author: 'You', text, time, own: true }] }))
    setDrafts(current => ({ ...current, [active.id]: '' }))
  }

  return <section className="chat-concept" data-variant={variant} data-thread={openThread || undefined} aria-label="Conversations">
    <aside inert={Boolean(panel)} className="chat-concept-inbox" aria-label="Inbox">
      <ConversationFilters query={query} onSearch={setQuery} filter={filter} onFilter={setFilter} searchRef={search}
        onFindFriends={() => window.location.assign('/playground?component=people')} />
      <WindowContent padded={false} className="chat-concept-list">
        {visible.map(thread => {
          const model = groups[thread.id]
          const name = model ? model.name : thread.name
          const latest = messages[thread.id].at(-1)
          const unread = read.includes(thread.id) ? 0 : thread.unread
          return <ConversationRow key={thread.id} name={name} selected={thread.id === active.id}
            onSelect={() => select(thread)} description={latest && latest.text}
            avatar={<Avatar name={name} portrait={thread.portrait} photo={model && model.photo} tone={model && thread.id} />}
            metadata={<span className="chat-concept-metadata"><time>{latest && latest.time}</time>
              {unread > 0 && <span aria-label={unread + ' unread'}>{unread}</span>}</span>} />
        })}
        {!visible.length && <p className="app-concept-empty">No matching conversations.</p>}
      </WindowContent>
    </aside>
    <section inert={Boolean(panel)} className="chat-concept-conversation" aria-label={(group ? group.name : active.name) + ' conversation'} data-panel={panel}>
      <WindowHeader className="chat-concept-header">
        <IconTooltipButton iconOnly className="chat-concept-back" variant="ghost" aria-label="Back to conversations" onClick={() => {
          setOpenThread(false)
          requestAnimationFrame(() => { if (search.current) search.current.focus() })
        }}><AltArrowLeftIcon size={17} aria-hidden="true" /></IconTooltipButton>
        <Avatar name={group ? group.name : active.name} portrait={active.portrait} photo={group && group.photo} tone={group && active.id} />
        <div><h2>{group ? group.name : active.name}</h2><p>{group ? (group.members.length + 1) + ' members' : active.people}</p></div>
        {room && <ScreeningButton live={Boolean(room.screening)} canStart={room.canStart} onClick={() => onScreening(room)} size="toolbar" />}
        <IconTooltipButton ref={trigger} variant="secondary" size="toolbar" iconOnly aria-label={group ? 'Group settings' : 'Chat settings'} aria-expanded={Boolean(panel)} aria-haspopup="dialog"
          onClick={() => {
            if (group) group.show('Group settings')
            setPanel(panel ? undefined : group ? 'group' : 'wallpaper')
          }}><SettingsIcon size={17}/></IconTooltipButton>
      </WindowHeader>
      <div className="chat-concept-body">
      <MessageLog className="chat-concept-log" label="Messages" ref={log} style={{'--chat-art': wallpaper.image} as React.CSSProperties}>
        <span className="chat-concept-date">Today</span>
        {threadMessages.map(message => <ChatMessage key={message.id} time={message.time} own={message.own}
          author={active.group && !message.own ? message.author : undefined}
          avatar={!message.own && <Avatar name={message.author} portrait={message.author.toLowerCase()} size="small" />}>
          {message.text}
        </ChatMessage>)}
      </MessageLog>
      </div>
      <form className="chat-concept-composer" onSubmit={send}>
        <MessageComposer value={draft} onValueChange={value => setDrafts(current => ({ ...current, [active.id]: value }))}
          placeholder="Write a message…" aria-label="Message" maxLength={500} canSend={Boolean(draft.trim())} />
      </form>
    </section>
    <ChatSettingsDialog title={panel === 'group' ? 'Conversation settings' : 'Chat appearance'} open={Boolean(panel)}
      onOpenChange={open => { if (!open) setPanel(undefined) }} trigger={trigger}
      onBack={panel === 'wallpaper' && group ? () => setPanel('group') : undefined}>
      {panel === 'group' && group && <><Pane m={group} background={{ image: wallpaper.image, open: () => setPanel('wallpaper') }}/>{group.page === 'Invite friends' && <Button onClick={() => group.show('Group settings')}>Back to group settings</Button>}</>}
      {panel === 'wallpaper' && <ChatWallpaperPicker wallpaper={wallpaper} />}
    </ChatSettingsDialog>
  </section>
}
