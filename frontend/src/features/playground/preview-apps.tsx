import { useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Input } from '@ui-sdk/react/input'
import { ClapperboardIcon, FolderWithFilesIcon } from '@solar-icons/react/linear'
import { wallpapers, type Wallpaper } from '../desktop/appearance'

type ConversationEntry = { id: string; name: string; seed: string }

export type PreviewRoom = ConversationEntry & {
  members: number
  wallpaper: Wallpaper
  screening: boolean
}

export const previewRooms: PreviewRoom[] = [
  { id: 'film', name: 'Film Club', seed: 'Anyone up for a harbor short tonight?', members: 9, wallpaper: 'harbor', screening: true },
  { id: 'after-hours', name: 'After Hours', seed: 'I left the room open for a late screening.', members: 5, wallpaper: 'rain-garden', screening: false },
  { id: 'animation', name: 'Animation Club', seed: 'What should we screen next week?', members: 7, wallpaper: 'hillside', screening: false },
]

export function Conversation({ entries, activeId, select, messages, send, kind, footer }: {
  entries: ConversationEntry[]
  activeId: string
  select: (id: string) => void
  messages: string[]
  send: (message: string) => void
  kind: 'room' | 'dm'
  footer?: React.ReactNode
}) {
  const [draft, setDraft] = useState('')
  const selected = entries.find(entry => entry.id === activeId) ?? entries[0]
  return <div className="preview-app-conversation">
    <nav aria-label={kind === 'room' ? 'Rooms' : 'Friends'}>
      {entries.map(entry => <Button key={entry.id} className="shiba-button preview-app-row" data-variant="ghost"
        aria-pressed={entry.id === selected.id} onClick={() => { select(entry.id); setDraft('') }}>
        {kind === 'room' ? <FolderWithFilesIcon size={16} aria-hidden="true" />
          : <span className="preview-app-avatar" aria-hidden="true">{entry.name[0]}</span>}
        {entry.name}
      </Button>)}
    </nav>
    <section aria-label={kind === 'room' ? selected.name + ' room chat' : 'DM with ' + selected.name}>
      <header><h2>{selected.name}</h2>{footer}</header>
      <div className="preview-app-messages" role="log">
        {selected.seed && <div><strong>{kind === 'room' ? 'Maya' : selected.name}</strong><p>{selected.seed}</p></div>}
        {messages.map((message, index) => <div data-own key={index}><strong>You</strong><p>{message}</p></div>)}
      </div>
      <form onSubmit={event => {
        event.preventDefault()
        if (!draft.trim()) return
        send(draft.trim())
        setDraft('')
      }}>
        <Input aria-label={kind === 'room' ? 'Message the room' : 'Message ' + selected.name}
          value={draft} onValueChange={setDraft} maxLength={500} placeholder="Write a message…" />
        <Button className="shiba-button" data-variant="primary" type="submit" disabled={!draft.trim()}>Send</Button>
      </form>
    </section>
  </div>
}

export function PreviewRooms({ rooms, activeId, select, messages, send, updateRoom, openBrowser }: {
  rooms: PreviewRoom[]
  activeId: string
  select: (id: string) => void
  messages: string[]
  send: (message: string) => void
  updateRoom: (room: PreviewRoom) => void
  openBrowser: () => void
}) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const selected = rooms.find(room => room.id === activeId) ?? rooms[0]
  if (settingsOpen) return <section className="preview-browser-app" aria-label="Room settings">
    <header><h2>Room settings</h2><Button className="shiba-button" onClick={() => setSettingsOpen(false)}>Back to room</Button></header>
    <label>Room name <Input aria-label="Room name" value={selected.name} maxLength={36}
      onValueChange={name => { if (name.trim()) updateRoom({ ...selected, name }) }} /></label>
    <label>Room wallpaper <select aria-label="Room wallpaper" value={selected.wallpaper} onChange={event => {
      const wallpaper = event.target.value
      if (wallpaper === 'harbor' || wallpaper === 'hillside' || wallpaper === 'rain-garden') updateRoom({ ...selected, wallpaper })
    }}>{Object.entries(wallpapers).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    <div className="preview-room-wallpaper" data-wallpaper={selected.wallpaper} />
  </section>
  return <Conversation kind="room" entries={rooms} activeId={activeId} select={select} messages={messages} send={send}
    footer={<div className="preview-room-actions">
      <Button className="shiba-button" onClick={() => setSettingsOpen(true)}>Room settings</Button>
      <Button className="shiba-button" onClick={openBrowser}>Open Browser</Button>
    </div>} />
}

export function PreviewBrowser({ rooms, selected, select, join }: {
  rooms: PreviewRoom[]
  selected: string
  select: (id: string) => void
  join: (room: PreviewRoom) => void
}) {
  const selectedRoom = rooms.find(room => room.id === selected) ?? rooms[0]
  return <section className="preview-browser-app" aria-label="Choose a room to watch">
    <header><h2>Screenings</h2></header>
    <div className="preview-screening-rooms">
      {rooms.map(room => <Button key={room.id} className="shiba-button preview-app-row preview-screening-room" data-variant="ghost"
        aria-pressed={room.id === selectedRoom.id} onClick={() => select(room.id)}>
        <span className="preview-room-wallpaper" data-wallpaper={room.wallpaper} />
        <span><strong>{room.name}</strong><small>{room.screening ? 'Screening in progress' : room.members + ' members'}</small></span>
      </Button>)}
    </div>
    <Button className="shiba-button" data-variant="primary" onClick={() => join(selectedRoom)}>
      <ClapperboardIcon size={15} aria-hidden="true" />{selectedRoom.screening ? 'Join screening' : 'Start screening'}
    </Button>
  </section>
}
