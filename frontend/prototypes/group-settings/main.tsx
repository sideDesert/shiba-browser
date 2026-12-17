import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpIcon } from '@solar-icons/react/linear/arrow-up'
import { ChatRoundIcon } from '@solar-icons/react/linear/chat-round'
import { CloseIcon } from '@solar-icons/react/linear/close'
import { MagnifierIcon } from '@solar-icons/react/linear/magnifier'
import { SettingsIcon } from '@solar-icons/react/linear/settings'
import { Avatar } from '../../src/components/ui/avatar'
import { Button } from '../../src/components/ui/button'
import { Input } from '../../src/components/ui/input'
import { Compact } from './compact'
import { Sidebar } from './sidebar'
import { Tabbed } from './tabs'
import { TaskDialog } from './tasks'
import { wallpaperImage, type Person, type SettingsProps, type Task, type Wallpaper } from './sections'
import '../../src/styles.css'
import './styles.css'
import './picker.css'

const variants = [
  { name: 'Compact', Layout: Compact },
  { name: 'Sidebar', Layout: Sidebar },
  { name: 'Tabbed', Layout: Tabbed },
]

const initialMembers: Person[] = [
  { id: 'maya', name: 'Maya Chen' },
  { id: 'jordan', name: 'Jordan Lee' },
  { id: 'leena', name: 'Leena Rao' },
  { id: 'theo', name: 'Theo Kim' },
]

const initialMessages = [
  { id: 1, from: 'Leena', time: '18:42', body: 'Friday screening? I finally found a good copy of the film.' },
  { id: 2, from: 'Maya', time: '18:46', body: 'Friday works. I can host at eight.' },
  { id: 3, from: 'Jordan', time: '18:51', body: 'Perfect. I’ll bring the snacks 🍿' },
]

function Picker() {
  const requested = Number.parseInt(new URLSearchParams(location.search).get('v') ?? '', 10)
  const [current, setCurrent] = useState(requested >= 1 && requested <= variants.length ? requested - 1 : 0)
  const picker = useRef<HTMLElement>(null)
  const highlight = useRef<HTMLSpanElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  useLayoutEffect(() => {
    function moveHighlight() {
      const button = items.current[current]!
      highlight.current!.style.width = button.offsetWidth + 'px'
      highlight.current!.style.transform = `translateX(${button.offsetLeft}px)`
    }
    moveHighlight()
    const url = new URL(location.href)
    url.searchParams.set('v', String(current + 1))
    history.replaceState(null, '', url)
    window.addEventListener('resize', moveHighlight)
    return () => window.removeEventListener('resize', moveHighlight)
  }, [current])

  useEffect(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => { if (picker.current) picker.current.setAttribute('data-ready', '') }))
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const number = Number.parseInt(event.key, 10)
      if (number >= 1 && number <= variants.length) setCurrent(number - 1)
      else if (event.key === 'ArrowRight') setCurrent(index => (index + 1) % variants.length)
      else if (event.key === 'ArrowLeft') setCurrent(index => (index - 1 + variants.length) % variants.length)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return <>
    <Preview key={current} variant={current} />
    <nav ref={picker} className="proto-picker" aria-label="Prototype variants">
      <span ref={highlight} className="proto-picker-highlight" aria-hidden="true"></span>
      {variants.map(({ name }, index) => <Button variant="unstyled" key={name} ref={button => { items.current[index] = button }}
        className="proto-picker-item" data-active={current === index ? '' : undefined}
        aria-current={current === index ? 'true' : undefined} onClick={() => setCurrent(index)}>{name}</Button>)}
    </nav>
  </>
}

function Preview({ variant }: { variant: number }) {
  const { name: layoutName, Layout } = variants[variant]
  const [name, setName] = useState('Film Club')
  const [portrait, setPortrait] = useState<string>()
  const [wallpaper, setWallpaper] = useState<Wallpaper>('rain-garden')
  const [members, setMembers] = useState(initialMembers)
  const [host, setHost] = useState(initialMembers[0])
  const [open, setOpen] = useState(true)
  const [task, setTask] = useState<Task>()
  const [outcome, setOutcome] = useState<'left' | 'deleted'>()
  const [notice, setNotice] = useState('')
  const [message, setMessage] = useState('')
  const [messages, setMessages] = useState(initialMessages)
  const settingsTrigger = useRef<HTMLButtonElement>(null)
  const closeSettings = useRef<HTMLButtonElement>(null)
  const resetTrigger = useRef<HTMLButtonElement>(null)
  const liveChat = useRef<HTMLDivElement>(null)
  const sidebar = variant === 1

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 4200)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (liveChat.current) liveChat.current.scrollTop = liveChat.current.scrollHeight
  }, [messages.length])

  useEffect(() => {
    if (!open || task) return
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') toggle(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [open, task])

  function toggle(next: boolean) {
    setOpen(next)
    requestAnimationFrame(() => {
      const trigger = next ? closeSettings.current : settingsTrigger.current
      if (trigger) trigger.focus()
    })
  }

  function end(result: 'left' | 'deleted') {
    setOutcome(result)
    setOpen(false)
    requestAnimationFrame(() => { if (resetTrigger.current) resetTrigger.current.focus() })
  }

  function reset() {
    setName('Film Club')
    setPortrait(undefined)
    setWallpaper('rain-garden')
    setMembers(initialMembers)
    setHost(initialMembers[0])
    setMessages(initialMessages)
    setMessage('')
    setNotice('')
    setOutcome(undefined)
    toggle(true)
  }

  const settings: SettingsProps = {
    name, portrait, wallpaper, members, host, isHost: host.id === 'maya',
    request: setTask,
    announce: setNotice,
    upload(file) {
      if (!file) return
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') setPortrait(reader.result)
        setNotice('Group photo updated.')
      }
      reader.readAsDataURL(file)
    },
  }

  return <main className="preview" data-layout={layoutName.toLowerCase()}>
    <div className="chat-window">
      <div className="window-bar">
        <div className="window-lights" aria-hidden="true"><span></span><span></span><span></span></div>
        <span>Chat</span>
      </div>
      <div className="window-content">
        <aside className="inbox" aria-label="Conversations" inert={open && !sidebar}>
          <div className="search-preview"><MagnifierIcon size={17} />Search conversations</div>
          <div className="inbox-label">Conversations</div>
          {!outcome && <div className="conversation-item active">
            <Avatar group name={name} src={portrait} />
            <div><strong>{name}</strong><small>{members.length} members</small></div>
          </div>}
          <div className="conversation-item">
            <Avatar name="Leena Rao" colorKey="leena" /><div><strong>Leena Rao</strong><small>Direct message</small></div>
          </div>
          <div className="conversation-item">
            <Avatar group name="After Hours" /><div><strong>After Hours</strong><small>5 members</small></div>
          </div>
        </aside>
        <div className="conversation" inert={open && !sidebar}>
          {outcome ? <div className="chat-empty">
            <ChatRoundIcon size={28} aria-hidden="true" />
            <h2>{outcome === 'deleted' ? 'Group deleted' : 'You left the group'}</h2>
            <Button ref={resetTrigger} onClick={reset}>Reset preview</Button>
          </div> : <>
            <header className="chat-header">
              <Avatar group name={name} src={portrait} />
              <div><strong>{name}</strong><small>Group chat</small></div>
              <Button ref={settingsTrigger} size="toolbar" iconOnly aria-label="Open group settings" aria-expanded={open}
                onClick={() => toggle(!open)}><SettingsIcon size={20} aria-hidden="true" /></Button>
            </header>
            <div className="chat-wallpaper" style={{ backgroundImage: wallpaperImage(wallpaper) }}>
              <div className="messages" ref={liveChat}>
                <div className="chat-date"><time dateTime="2026-12-11">11 Dec 2026</time></div>
                {messages.map(item => <div key={item.id} className="message" data-you={item.from === 'Maya' || undefined}>
                  <div><strong>{item.from}</strong><time>{item.time}</time></div>
                  <p>{item.body}</p>
                </div>)}
              </div>
              <form className="composer" onSubmit={event => {
                event.preventDefault()
                if (!message.trim()) return
                const time = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })
                setMessages(current => [...current, { id: current.length + 1, from: 'Maya', time, body: message.trim() }])
                setMessage('')
              }}>
                <Input aria-label="Message" placeholder="Write a message…" value={message} onValueChange={setMessage} />
                <Button type="submit" iconOnly variant="primary" aria-label="Send message" disabled={!message.trim()}>
                  <ArrowUpIcon size={18} aria-hidden="true" />
                </Button>
              </form>
            </div>
          </>}
        </div>
        {open && <div className="settings-layer">
          <section className="settings" aria-labelledby="settings-heading">
            <header className="settings-header">
              <h1 id="settings-heading">Group settings</h1>
              <Button ref={closeSettings} variant="ghost" iconOnly aria-label="Close group settings" onClick={() => toggle(false)}>
                <CloseIcon size={19} aria-hidden="true" />
              </Button>
            </header>
            <Layout settings={settings} />
          </section>
        </div>}
      </div>
    </div>
    <div className="preview-notice" role="status">{notice}</div>
    {task && <TaskDialog key={task.kind} task={task} settings={settings} close={() => setTask(undefined)}
      transfer={(person, leave) => {
        setHost(person)
        if (leave) end('left')
        else {
          setNotice(`${person.name} is now the host.`)
          requestAnimationFrame(() => { if (closeSettings.current) closeSettings.current.focus() })
        }
      }}
      end={end}
      rename={value => { setName(value); setTask(undefined); setNotice('Group name saved.') }}
      changeWallpaper={setWallpaper}
      invite={person => { setMembers(current => [...current, person]); setNotice(`${person.name} joined the group.`) }} />}
  </main>
}

createRoot(document.getElementById('stage')!).render(<Picker />)
