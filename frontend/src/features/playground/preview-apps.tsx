import { WindowContent, WindowHeader } from '../../components/ui/window'
import { ChatMessage } from '../../components/ui/chat-message'
import { ScreeningButton } from '../rooms/screening-button'
import { MessageComposer, MessageLog } from '../../components/ui/message-composer'
import { Field } from '../../components/ui/field'
import { Select } from '../../components/ui/select'
import { useState } from 'react'
import { Button } from '../../components/ui/button'
import { Avatar } from '../../components/ui/avatar'
import { Input } from '../../components/ui/input'
import { FolderWithFilesIcon } from '@solar-icons/react/linear'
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
      {entries.map(entry => <Button size="stack" key={entry.id} className="preview-app-row" variant="ghost"
        aria-pressed={entry.id === selected.id} onClick={() => { select(entry.id); setDraft('') }}>
        {kind === 'room' ? <FolderWithFilesIcon size={16} aria-hidden="true" />
          : <Avatar size="small" name={entry.name} />}
        <span className="min-w-0 whitespace-normal wrap-anywhere">{entry.name}</span>
      </Button>)}
    </nav>
    <section aria-label={kind === 'room' ? selected.name + ' room chat' : 'DM with ' + selected.name}>
      <WindowHeader><h2>{selected.name}</h2>{footer}</WindowHeader>
      <MessageLog className="preview-app-messages" label="Messages">
        {selected.seed && <ChatMessage author={kind === 'room' ? 'Maya' : selected.name}>{selected.seed}</ChatMessage>}
        {messages.map((message, index) => <ChatMessage key={index} author="You" own>{message}</ChatMessage>)}
      </MessageLog>
      <form onSubmit={event => {
        event.preventDefault()
        if (!draft.trim()) return
        send(draft.trim())
        setDraft('')
      }}>
        <MessageComposer aria-label={kind === 'room' ? 'Message the room' : 'Message ' + selected.name}
          value={draft} onValueChange={setDraft} maxLength={500} placeholder="Write a message…" canSend={Boolean(draft.trim())} showSendLabel />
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
    <WindowHeader><h2>Room settings</h2><Button onClick={() => setSettingsOpen(false)}>Back to room</Button></WindowHeader>
    <WindowContent className="preview-browser-content preview-room-settings">
      <Field label="Room name"><Input value={selected.name} maxLength={36}
        onValueChange={name => { if (name.trim()) updateRoom({ ...selected, name }) }} /></Field>
      <Field label="Room wallpaper"><Select options={wallpapers} value={selected.wallpaper}
        onValueChange={wallpaper => updateRoom({ ...selected, wallpaper })} /></Field>
      <div className="preview-room-wallpaper" data-wallpaper={selected.wallpaper} />
    </WindowContent>
  </section>
  return <Conversation kind="room" entries={rooms} activeId={activeId} select={select} messages={messages} send={send}
    footer={<div className="preview-room-actions">
      <Button onClick={() => setSettingsOpen(true)}>Room settings</Button>
      <Button onClick={openBrowser}>Watch in Cinema</Button>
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
    <WindowHeader><h2>Screenings</h2></WindowHeader>
    <WindowContent className="preview-browser-content">
      <div className="preview-screening-rooms">
        {rooms.map(room => <Button size="row" key={room.id} className="preview-app-row preview-screening-room" variant="ghost"
          aria-pressed={room.id === selectedRoom.id} onClick={() => select(room.id)}>
          <span className="preview-room-wallpaper" data-wallpaper={room.wallpaper} />
          <span><strong>{room.name}</strong><small>{room.screening ? 'Screening in progress' : room.members + ' members'}</small></span>
        </Button>)}
      </div>
      <ScreeningButton live={selectedRoom.screening} variant="primary" onClick={() => join(selectedRoom)} />
    </WindowContent>
  </section>
}
