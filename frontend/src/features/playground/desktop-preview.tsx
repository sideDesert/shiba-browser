import { useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Input } from '@ui-sdk/react/input'
import { RoomLayout } from './room-layouts/room-layout'
import { Conversation, PreviewBrowser, PreviewRooms, previewRooms, type PreviewRoom } from './preview-apps'
import './preview-apps.css'
import { Workspace, type WorkspaceBars } from '../desktop/workspace'
import { useWindows } from '../desktop/windows'

type SetFriends = (friends: string[]) => void

function PreviewFriends({ friends, setFriends, openChat }: { friends: string[]; setFriends: SetFriends; openChat: (friend: string) => void }) {
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)
  const duplicate = friends.some(friend => friend.toLowerCase() === name.trim().toLowerCase())
  return <div className="desk-app-content p-[14px] [&_h2]:text-[20px] [&_h2]:font-[650] [&_h2]:tracking-[-.045em] [&_h3]:font-[550]
        [&_h3]:m-[12px_0_6px] [&_h3]:text-[13px]">
    <div className="desk-section-title flex flex-wrap items-center gap-[7px] justify-between [&_button]:inline-flex
        [&_button]:items-center [&_button]:gap-[6px] [&_button]:min-h-[31px]
        [&_button]:[border:1px_solid_var(--rim)] [&_button]:[color:var(--text)]
        [&_button]:[background:var(--raised)] [&_button]:p-[5px_9px] [&_button]:text-[12px]"><h2>Friends</h2><Button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add friend'}</Button></div>
    {adding && <form className="desk-friend-form [&_button]:inline-flex [&_button]:items-center [&_button]:gap-[6px]
        [&_button]:min-h-[31px] [&_button]:[border:1px_solid_var(--rim)] [&_button]:[color:var(--text)]
        [&_button]:[background:var(--raised)] [&_button]:p-[5px_9px] [&_button]:text-[12px] [&_input]:inline-flex
        [&_input]:items-center [&_input]:gap-[6px] [&_input]:min-h-[31px] [&_input]:[border:1px_solid_var(--rim)]
        [&_input]:[color:var(--text)] [&_input]:[background:var(--raised)] [&_input]:p-[5px_9px]
        [&_input]:text-[12px] flex flex-wrap gap-1 [padding-top:8px] [&_input]:min-w-0 [&_input]:[flex:1]" onSubmit={event => {
      event.preventDefault()
      if (!name.trim() || duplicate) return
      setFriends([...friends, name.trim()]); setName(''); setAdding(false)
    }}>
      <Input aria-label="Friend name" placeholder="Friend name" maxLength={50} value={name} onValueChange={setName} />
      <Button type="submit" disabled={!name.trim() || duplicate}>Add</Button>
      {duplicate && <small role="status">Already in your friends list.</small>}
    </form>}
    <ul className="desk-friends [&_small]:text-[11px] [&_small]:[color:var(--muted)] mt-[8px] [&_li]:flex [&_li]:items-center
        [&_li]:gap-2 [&_li]:p-[6px_0] [&_li]:text-[13px] [&_li]:[border-top:1px_solid_var(--rim)]
        [&_li]:[overflow-wrap:anywhere] [&_small]:[margin-inline-start:auto] [&_small]:whitespace-nowrap">{friends.map((friend,i) => <li key={friend}>
      <span className="desk-avatar w-[25px] h-[25px] grid [flex:0_0_auto] place-items-center text-[12px]
        rounded-[var(--room-radius)] [background:#c7b1ca] [color:#422646] [&[data-tint='1']]:[background:#e5b876]
        [&[data-tint='1']]:[color:#442e20] [&[data-tint='2']]:[background:#a8c7bf]
        [&[data-tint='2']]:[color:#293f39]" data-tint={i % 3}>{Array.from(friend)[0]}</span>
      <span>{friend}</span><Button className="preview-app-button preview-message-friend" aria-label={'Message ' + friend}
        onClick={() => openChat(friend)}>Message</Button>
    </li>)}</ul>
  </div>
}

export function DesktopPreview({ Top, Bottom }: WorkspaceBars = {}) {
  const [rooms, setRooms] = useState(previewRooms)
  const [friends, setFriends] = useState(['Maya', 'Jordan', 'Theo'])
  const [showFriends, setShowFriends] = useState(false)
  const [activeFriend, setActiveFriend] = useState(friends[0])
  const [activeRoomId, setActiveRoomId] = useState(previewRooms[0].id)
  const [screeningRoomId, setScreeningRoomId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Record<string, string[]>>({})
  const windows = useWindows()
  const screeningRoom = rooms.find(room => room.id === screeningRoomId)

  function appendMessage(conversationId: string, message: string) {
    setMessages(previous => ({ ...previous, [conversationId]: [...(previous[conversationId] ?? []), message] }))
  }

  function updateRoom(updated: PreviewRoom) {
    setRooms(previous => previous.map(room => room.id === updated.id ? updated : room))
  }

  return <Workspace preview windows={windows} Top={Top} Bottom={Bottom} renderApp={(id, open) => {
    if (id === 'browser') return screeningRoom
      ? <RoomLayout key={screeningRoom.id} direction="gallery" defaultRosterWidth={230} embedded roomName={screeningRoom.name}
          onCallChange={isJoined => { if (!isJoined) setScreeningRoomId(null) }} />
      : <PreviewBrowser rooms={rooms} selected={activeRoomId} select={setActiveRoomId} join={room => {
          if (!room.screening) updateRoom({ ...room, screening: true })
          setScreeningRoomId(room.id)
        }} />
    if (id === 'chat') return showFriends
      ? <PreviewFriends friends={friends} setFriends={setFriends} openChat={friend => {
          setActiveFriend(friend)
          setShowFriends(false)
        }} />
      : <Conversation kind="dm" activeId={activeFriend}
      entries={friends.map(friend => ({ id: friend, name: friend, seed: friend === 'Maya' ? 'Are you around to watch something later?' : '' }))}
      select={setActiveFriend} messages={messages['friend:' + activeFriend] ?? []}
      send={message => appendMessage('friend:' + activeFriend, message)}
      footer={<Button className="preview-app-button" onClick={() => setShowFriends(true)}>Contacts</Button>} />
    return <PreviewRooms rooms={rooms} activeId={activeRoomId} select={setActiveRoomId} updateRoom={updateRoom}
      messages={messages['room:' + activeRoomId] ?? []} send={message => appendMessage('room:' + activeRoomId, message)}
      openBrowser={() => open('browser')} />
  }} />
}
