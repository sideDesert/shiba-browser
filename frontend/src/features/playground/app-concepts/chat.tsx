import { SearchField } from '../../../shared/ui/search-field'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Input } from '@ui-sdk/react/input'
import { SegmentedControl, SegmentedControlItem } from '../../../shared/ui/segmented-control'
import { AltArrowLeftIcon, ClapperboardIcon, MapArrowUpIcon } from '@solar-icons/react/linear'
import { IconTooltipButton } from '../../../shared/ui/icon-tooltip-button'
import { cinemaSearchKey, type CinemaRoom } from '../../cinema/cinema-data'
import { sampleRooms } from '../cinema/cinema-data'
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

export function ChatConcept({ variant, onScreening }: { variant: 'inbox' | 'queue' | 'compact'; onScreening: (room: CinemaRoom) => void }) {
  const [active, setActive] = useState(conversations[0])
  const [openThread, setOpenThread] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [messages, setMessages] = useState(seed)
  const [read, setRead] = useState<string[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const log = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const draft = drafts[active.id] ?? ''
  const room = active.group && sampleRooms.find(room => room.id === active.id)
  const threadMessages = messages[active.id] ?? []
  const visible = conversations.filter(thread =>
    (filter === 'all' || Boolean(thread.group) === (filter === 'groups')) &&
    cinemaSearchKey(thread.name).includes(cinemaSearchKey(query)))

  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight }, [threadMessages, openThread])

  function select(thread: Thread) {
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
    <aside className="chat-concept-inbox" aria-label="Inbox">
      <div className="chat-concept-find">
        <SearchField ref={search} aria-label="Search conversations" placeholder="Search conversations" value={query} onValueChange={setQuery} />
        <SegmentedControl value={filter} onValueChange={next => setFilter(next ?? 'all')} aria-label="Conversation type">
          <SegmentedControlItem value="all">All</SegmentedControlItem>
          <SegmentedControlItem value="direct">Direct</SegmentedControlItem>
          <SegmentedControlItem value="groups">Groups</SegmentedControlItem>
        </SegmentedControl>
      </div>
      <div className="chat-concept-list">
        {visible.map(thread => {
          const latest = messages[thread.id].at(-1)
          const unread = read.includes(thread.id) ? 0 : thread.unread
          return <Button key={thread.id} className="chat-concept-thread" aria-label={thread.name}
            aria-pressed={thread.id === active.id} onClick={() => select(thread)}>
            <Avatar name={thread.name} portrait={thread.portrait} />
            <span className="chat-concept-summary"><span>{thread.name}</span><small>{latest && latest.text}</small></span>
            <span className="chat-concept-metadata"><time>{latest && latest.time}</time>
              {unread > 0 && <span aria-label={unread + ' unread'}>{unread}</span>}</span>
          </Button>
        })}
        {!visible.length && <p className="app-concept-empty">No matching conversations.</p>}
      </div>
    </aside>
    <section className="chat-concept-conversation" aria-label={active.name + ' conversation'}>
      <header className="chat-concept-header">
        <IconTooltipButton className="shiba-button shiba-icon-button chat-concept-back" data-variant="ghost" aria-label="Back to conversations" onClick={() => {
          setOpenThread(false)
          requestAnimationFrame(() => { if (search.current) search.current.focus() })
        }}><AltArrowLeftIcon size={17} aria-hidden="true" /></IconTooltipButton>
        <Avatar name={active.name} portrait={active.portrait} />
        <div><h2>{active.name}</h2><p>{active.people}</p></div>
        {room && (room.screening || room.canStart) && <Button onClick={() => onScreening(room)}
          className="shiba-button chat-concept-screening">
          <ClapperboardIcon size={15} aria-hidden="true" />{room.screening ? 'Join screening' : 'Start screening'}
        </Button>}
      </header>
      <div className="chat-concept-log" role="log" ref={log}>
        <span className="chat-concept-date">Today</span>
        {threadMessages.map(message => <article className="chat-concept-message" data-own={message.own || undefined} key={message.id}>
          {!message.own && <Avatar name={message.author} portrait={message.author.toLowerCase()} />}
          <div>
            {active.group && !message.own && <span>{message.author}</span>}
            <p>{message.text}</p><time>{message.time}</time>
          </div>
        </article>)}
      </div>
      <form className="chat-concept-composer" onSubmit={send}>
        <div><Input value={draft} onValueChange={value => setDrafts(current => ({ ...current, [active.id]: value }))}
          placeholder="Write a message…" aria-label="Message" maxLength={500} />
          <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="primary" type="submit" aria-label="Send message" disabled={!draft.trim()}>
            <MapArrowUpIcon size={17} aria-hidden="true" />
          </IconTooltipButton>
        </div>
      </form>
    </section>
  </section>
}
