import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ChatRoundDotsIcon, CloseCircleIcon, SettingsIcon, UserPlusIcon } from '@solar-icons/react/linear'
import { Avatar } from '../../../components/ui/avatar'
import { Button } from '../../../components/ui/button'
import { Dialog, DialogActions, DialogClose, DialogHeading } from '../../../components/ui/dialog'
import { Field } from '../../../components/ui/field'
import { IconTooltipButton } from '../../../components/ui/icon-tooltip-button'
import { Input } from '../../../components/ui/input'
import { InviteQR } from '../../../components/ui/invite-qr'
import { PersonRow } from '../../../components/ui/person-row'
import { ReferenceID } from '../../../components/ui/reference-id'
import { useTheme } from '../../../shared/theme/theme'
import { roomInviteUrl } from '../../rooms/room-invite-url'

const initialName = 'Friday Film Club'
const inviteCode = 'Friday-Film-26'
const portrait = (id: string) => '/assets/prototypes/room-layouts/' + id + '.webp'
const members = [
  { id: 'maya', name: 'Maya Rao', portrait: portrait('maya'), role: 'Owner' },
  { id: 'jordan', name: 'Jordan Lee', portrait: portrait('jordan'), role: 'Member' },
]
const friends = [
  { id: 'nina', name: 'Nina Chen', portrait: portrait('nina') },
  { id: 'theo', name: 'Theo Park', portrait: portrait('theo') },
]

type Panel = 'chat' | 'settings' | 'invite' | 'friends'

export function useRoomPreview() {
  const [name, setName] = useState(initialName)
  const [panel, setPanel] = useState<Panel>()
  const [invited, setInvited] = useState<string[]>([])
  const [messages, setMessages] = useState<string[]>([])
  const opener = useRef<HTMLElement>(null)

  function open(next: Panel) {
    return (event: MouseEvent<HTMLElement>) => {
      opener.current = event.currentTarget
      setPanel(next)
    }
  }

  return { name, setName, memberCount: members.length, panel, setPanel, open, opener, invited, setInvited, messages, setMessages }
}

export type RoomPreview = ReturnType<typeof useRoomPreview>

export function RoomName({ room, showCount = false }: { room: RoomPreview; showCount?: boolean }) {
  return <div className="room-proto-name">
    <h1>{room.name}</h1>
    {showCount && <p>{room.memberCount} members</p>}
  </div>
}

export function RoomActions({ room, onCover = false }: { room: RoomPreview; onCover?: boolean }) {
  return <div className="room-proto-actions">
    <Button variant="primary" size="toolbar" onClick={room.open('chat')}><ChatRoundDotsIcon size={17} aria-hidden="true" />Open chat</Button>
    <IconTooltipButton variant={onCover ? 'overlay' : 'ghost'} size="toolbar" iconOnly aria-label="Group settings"
      onClick={room.open('settings')}><SettingsIcon size={19} aria-hidden="true" /></IconTooltipButton>
  </div>
}

export function RoomMembers() {
  return <ul className="room-proto-members">
    {members.map(person => <PersonRow key={person.id} person={person} divided={false}>
      <small>{person.role}</small>
    </PersonRow>)}
  </ul>
}

export function InviteHeading({ room }: { room: RoomPreview }) {
  return <Button variant="ghost" size="toolbar" onClick={room.open('invite')}>
    <UserPlusIcon size={16} aria-hidden="true" />Invite a friend
  </Button>
}

function InviteShare() {
  const [url, setUrl] = useState('')
  useEffect(() => setUrl(roomInviteUrl(inviteCode)), [])

  return <div className="room-proto-invite-methods">
    <ReferenceID label="Invite code" value={inviteCode} />
    <div className="room-proto-qr">
      {url && <InviteQR url={url} title="QR code to join this room" size="compact">Scan to join</InviteQR>}
    </div>
  </div>
}

export function InviteOptions({ room }: { room: RoomPreview }) {
  return <div className="room-proto-invite-options">
    <InviteShare />
    <Button variant="ghost" size="toolbar" className="room-proto-invite-friends" onClick={room.open('friends')}>
      <UserPlusIcon size={16} aria-hidden="true" />Invite a friend
    </Button>
  </div>
}

function FriendInvites({ room }: { room: RoomPreview }) {
  const [status, setStatus] = useState('')
  return <div className="room-proto-friends">
    <ul>
      {friends.map(person => {
        const invited = room.invited.includes(person.id)
        return <PersonRow key={person.id} person={person}>
          <Button type="button" size="compact" disabled={invited} aria-label={invited ? person.name + ' invited' : 'Invite ' + person.name}
            onClick={() => {
              room.setInvited(current => [...current, person.id])
              setStatus('Invited ' + person.name + '.')
            }}>{invited ? 'Invited' : 'Invite'}</Button>
        </PersonRow>
      })}
    </ul>
    <p className="sr-only" role="status">{status}</p>
  </div>
}

function Chat({ room }: { room: RoomPreview }) {
  const [draft, setDraft] = useState('')
  return <>
    <ul className="room-proto-chat" aria-label="Messages" aria-live="polite">
      <li><Avatar name="Jordan Lee" src={portrait('jordan')} size="small" /><div><strong>Jordan Lee</strong><p>How about an 8 pm start on Friday?</p></div></li>
      {room.messages.map((message, index) => <li key={index}><Avatar name="You" size="small" /><div><strong>You</strong><p>{message}</p></div></li>)}
    </ul>
    <form onSubmit={event => {
      event.preventDefault()
      if (!draft.trim()) return
      room.setMessages(current => [...current, draft.trim()])
      setDraft('')
    }}>
      <Field label="Message"><Input value={draft} onValueChange={setDraft} /></Field>
      <DialogActions><Button variant="primary" type="submit" disabled={!draft.trim()}>Send</Button></DialogActions>
    </form>
  </>
}

function Settings({ room }: { room: RoomPreview }) {
  const [name, setName] = useState(room.name)
  return <form onSubmit={event => {
    event.preventDefault()
    if (!name.trim()) return
    room.setName(name.trim())
    room.setPanel(undefined)
  }}>
    <Field label="Group name"><Input value={name} onValueChange={setName} maxLength={100} required /></Field>
    <DialogActions><DialogClose>Cancel</DialogClose><Button variant="primary" type="submit"
      disabled={!name.trim() || name.trim() === room.name}>Save</Button></DialogActions>
  </form>
}

export function RoomPanels({ room }: { room: RoomPreview }) {
  const { panel } = room
  const { theme } = useTheme()
  const title = panel === 'chat' ? room.name : panel === 'settings' ? 'Group settings' : 'Invite friends'
  return <Dialog open={Boolean(panel)} onOpenChange={open => { if (!open) room.setPanel(undefined) }}
    finalFocus={() => room.opener.current} className={'shiba-dialog room-proto-dialog room-proto-theme-' + theme}>
    {panel && <div key={panel}>
      <div className="room-proto-dialog-heading">
        <DialogHeading title={title} />
        <DialogClose render={<Button iconOnly variant="ghost" size="regular" />} aria-label="Close"><CloseCircleIcon size={20} aria-hidden="true" /></DialogClose>
      </div>
      {panel === 'chat' && <Chat room={room} />}
      {panel === 'settings' && <Settings room={room} />}
      {panel === 'friends' && <FriendInvites room={room} />}
      {panel === 'invite' && <>
        <InviteShare />
        <h2 className="room-proto-friends-heading">Send to a friend</h2>
        <FriendInvites room={room} />
      </>}
    </div>}
  </Dialog>
}
