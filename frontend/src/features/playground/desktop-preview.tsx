import { WindowContent, WindowHeader } from '../../components/ui/window'
import { Feedback } from '../../components/ui/feedback'
import { useState } from 'react'
import { Button } from '../../components/ui/button'
import { PersonRow } from '../../components/ui/person-row'
import { Input } from '../../components/ui/input'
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
  return <>
    <WindowHeader className="flex flex-wrap items-center gap-2 justify-between"><h2>Friends</h2><Button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add friend'}</Button></WindowHeader>
    <WindowContent>
      {adding && <form className="desk-friend-form flex flex-wrap gap-1 pt-2 [&_input]:flex-1" onSubmit={event => {
        event.preventDefault()
        if (!name.trim() || duplicate) return
        setFriends([...friends, name.trim()]); setName(''); setAdding(false)
      }}>
        <Input aria-label="Friend name" placeholder="Friend name" maxLength={50} value={name} onValueChange={setName} />
        <Button variant="primary" type="submit" disabled={!name.trim() || duplicate}>Add</Button>
        {duplicate && <Feedback as="small">Already in your friends list.</Feedback>}
      </form>}
      <ul className="desk-friends mt-2">{friends.map(friend => <PersonRow key={friend} person={{ name: friend }} avatarSize="small">
        <Button variant="ghost" aria-label={'Message ' + friend} onClick={() => openChat(friend)}>Message</Button>
      </PersonRow>)}</ul>
    </WindowContent>
  </>
}

export function DesktopPreview({ Top, Bottom }: WorkspaceBars = {}) {
  const [rooms, setRooms] = useState(previewRooms)
  const [friends, setFriends] = useState(['Maya', 'Jordan', 'Theo'])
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
      ? <WindowContent padded={false}><RoomLayout key={screeningRoom.id} direction="gallery" defaultRosterWidth={230} embedded roomName={screeningRoom.name}
          onCallChange={isJoined => { if (!isJoined) setScreeningRoomId(null) }} /></WindowContent>
      : <PreviewBrowser rooms={rooms} selected={activeRoomId} select={setActiveRoomId} join={room => {
          if (!room.screening) updateRoom({ ...room, screening: true })
          setScreeningRoomId(room.id)
        }} />
    if (id === 'friends') return <PreviewFriends friends={friends} setFriends={setFriends} openChat={friend => {
          setActiveFriend(friend)
          open('chat')
        }} />
    if (id === 'chat') return <Conversation kind="dm" activeId={activeFriend}
      entries={friends.map(friend => ({ id: friend, name: friend, seed: friend === 'Maya' ? 'Are you around to watch something later?' : '' }))}
      select={setActiveFriend} messages={messages['friend:' + activeFriend] ?? []}
      send={message => appendMessage('friend:' + activeFriend, message)}
      footer={<Button onClick={() => open('friends')}>Contacts</Button>} />
    return <PreviewRooms rooms={rooms} activeId={activeRoomId} select={setActiveRoomId} updateRoom={updateRoom}
      messages={messages['room:' + activeRoomId] ?? []} send={message => appendMessage('room:' + activeRoomId, message)}
      openBrowser={() => open('browser')} />
  }} />
}
