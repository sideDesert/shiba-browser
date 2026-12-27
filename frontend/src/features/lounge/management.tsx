import { type ReactNode, useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isInvitePath } from '../../lib/identifiers'
import { useIdentity } from './identity'
import { Icon } from '../../application/lounge/aqua/icons'
import { Key, Row, searchField } from '../../application/lounge/aqua/parts'
import { aqua } from '../../application/lounge/aqua/styles'
import { DangerAction, SheetActions, SheetConfirm, SheetEmpty, SheetSearch, SheetSection } from '../../application/lounge/aqua/sheets'
import { CopyCodeButton } from '../../components/ui/copy-code-button'
import { Field } from '../../components/ui/field'
import { Input } from '../../components/ui/input'
import { PhotoInput } from '../../components/ui/photo-input'
import { toast } from '../../components/ui/toast'
import { friendsApi } from '../friends/friends-api'
import type { useFriends } from '../friends/use-friends'
import { liveApi, type LiveRoom } from '../rooms/live-api'
import { roomStatus, type GroupMember } from '../rooms/room-contracts'
import { changeRoom, moderation, roomList, roomMembers, type Removal, type RoomChange } from '../rooms/room-queries'

type Choose = (id: string) => void

export function RoomForm({ join, choose }: { join: boolean; choose: Choose }) {
  const client = useQueryClient()
  const [value, setValue] = useState('')
  const submit = useMutation({
    mutationFn: (input: string) => {
      if (!join) return liveApi.createRoom(input)
      const url = URL.parse(input)
      if (!url) return liveApi.joinRoom(input)
      if (url.origin !== location.origin || !isInvitePath(url.pathname)) throw new Error('Use a Shiba room invite link.')
      return liveApi.joinRoom(url.pathname.slice('/join/'.length))
    },
    onSuccess: async room => {
      await client.cancelQueries({ queryKey: roomList.queryKey })
      client.setQueryData(roomList.queryKey, old => [room, ...(old ?? []).filter(r => r.id !== room.id)])
      void client.invalidateQueries({ queryKey: roomList.queryKey })
      choose('group:' + room.id)
    },
  })
  const label = join ? 'Invite code or link' : 'Room name'
  return <form className="flex flex-col gap-(--space-em-75)" onSubmit={event => {
    event.preventDefault()
    if (value.trim() && !submit.isPending) submit.mutate(value.trim())
  }}>
    <Field label={label}>
      <Input {...searchField} aria-label={label} required maxLength={join ? 2048 : 100} value={value} onValueChange={setValue} />
    </Field>
    <Key className="self-center" primary type="submit" disabled={submit.isPending || !value.trim()}>{join ? 'Join room' : 'Create room'}</Key>
    {submit.error && <p role="alert">{submit.error.message}</p>}
  </form>
}

export function FriendDirectory({ contacts, refresh, choose }: Pick<ReturnType<typeof useFriends>, 'contacts' | 'refresh'> & { choose: Choose }) {
  const [search, setSearch] = useState<{ phase: 'directory' | 'debouncing' | 'ready'; input: string }>({
    phase: 'directory', input: '',
  })
  const [removing, setRemoving] = useState('')
  const { input, phase } = search
  const term = input.trim()
  function setInput(value: string) {
    const next = value.trim()
    if (term !== next) setRemoving('')
    setSearch({ input: value, phase: next === term ? phase : next.length < 2 ? 'directory' : 'debouncing' })
  }
  useEffect(() => {
    if (phase !== 'debouncing') return
    const timeout = setTimeout(() => setSearch(current =>
      current.input.trim() === term ? { ...current, phase: 'ready' } : current), 250)
    return () => clearTimeout(timeout)
  }, [phase, term])
  const searching = phase !== 'directory'
  const results = useQuery({
    queryKey: ['friend-search', phase === 'ready' ? term : ''], enabled: phase === 'ready',
    queryFn: ({ signal }) => friendsApi.search(term, signal),
  })
  const change = useMutation({
    mutationFn: ([action, id]: Parameters<typeof friendsApi.act>) => friendsApi.act(action, id),
    onSuccess: () => setRemoving(''),
    onSettled: refresh,
  })
  const people = searching ? phase === 'ready' && results.data : contacts && contacts.friends
  const { icon } = useIdentity([...(people || []).map(p => p.id), ...(contacts ? contacts.sent.map(r => r.person.id) : [])])
  const busy = change.isPending
  return <>
    <SheetSearch label="Find a friend" placeholder="Search by name, email or #ID" value={input} change={setInput} />
    {contacts && contacts.myFriendNumber && <div className="flex flex-wrap items-center gap-2">
      <span className={aqua.caption}>Your ID</span>
      <CopyCodeButton friendId value={'#' + contacts.myFriendNumber} />
    </div>}
    {(!contacts || (searching && !people && !results.isError)) && <p role="status">Loading…</p>}
    {contacts && people && people.map(person => {
      const relationship = contacts.relationships.get(person.id)
      const isFriend = relationship && relationship.kind === 'friend'
      if (removing === person.id) return <SheetConfirm key={person.id} busy={busy} label="Confirm unfriend"
        cancel={() => setRemoving('')} confirm={() => change.mutate(['remove', person.id])}>
        Remove {person.name} from your friends?
      </SheetConfirm>
      return <div key={person.id} className="flex min-w-0 flex-wrap items-center justify-between gap-1">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          {isFriend
            ? <div className="grid w-full min-w-0 grid-cols-1 [&_.aq-label]:whitespace-normal [&_.aq-label]:wrap-anywhere">
                <Row name={person.name} icon={icon(person.id)} click={() => choose('direct:' + person.id)} />
              </div>
            : <span className="flex min-w-0 items-center gap-1 wrap-anywhere"><Icon name={icon(person.id)} />{person.name}</span>}
          {person.friendNumber && <CopyCodeButton friendId value={'#' + person.friendNumber} />}
        </div>
        {isFriend
          ? <Key tone="danger" disabled={busy} onClick={() => setRemoving(person.id)}>Unfriend</Key>
          : !relationship ? <Key disabled={busy} onClick={() => change.mutate(['invite', person.id])}>Add friend</Key>
            : relationship.kind === 'received' ? <Key disabled={busy} onClick={() => change.mutate(['accept', relationship.requestId])}>Accept</Key>
            : 'Request sent'}
      </div>
    })}
    {people && !people.length && <SheetEmpty icon="friends" hint={searching ? 'Try another name or ID.' : 'Search above to send a friend request.'}>
      {searching ? 'No matches.' : 'No friends yet.'}
    </SheetEmpty>}
    {!searching && contacts && contacts.sent.length > 0 && <SheetSection title="Sent requests">
      {contacts.sent.map(({ person, id }) => <div className="flex flex-wrap items-center justify-between gap-1" key={id}>
        <span><Icon name={icon(person.id)} /> {person.name}</span>
        <DangerAction disabled={busy} onClick={() => change.mutate(['withdraw', id])}>Withdraw request</DangerAction>
      </div>)}
    </SheetSection>}
    {phase === 'ready' && results.isError && <Key onClick={() => void results.refetch()}>Retry search</Key>}
    {change.error && <p role="alert">{change.error.message}</p>}
  </>
}

export function MemberDetails({ room, member, userId, removed, canUpload, children }: {
  children: ReactNode
  canUpload: boolean
  room?: LiveRoom; member?: GroupMember; userId?: string; removed: (id: string) => void
}) {
  const client = useQueryClient()
  const { icon } = useIdentity(member ? [member.id] : [])
  const roomName = room && room.name
  const [name, setName] = useState(roomName ?? '')
  const [confirm, setConfirm] = useState<Removal>()
  const command = useMutation({
    mutationFn: (action: RoomChange) => changeRoom(client, room!.id, action, member),
    onSuccess: status => {
      if (!room) return
      if (!status) return removed(room.id)
      setConfirm(undefined)
      toast.success(status)
    },
    onError: () => { if (room) void client.invalidateQueries({ queryKey: roomMembers(room.id).queryKey }) },
  })
  const busy = command.isPending
  const admin = room && room.role === 'admin'
  const manageMember = member && admin && userId && member.id !== userId
  const role = admin ? 'Admin' : 'Member'
  const canSave = name.trim() && name.trim() !== roomName
  const memberName = member && member.name
  const warnings = {
    delete: ['Delete room', `Delete “${roomName}” and its messages for everyone? This cannot be undone.`],
    leave: ['Leave room', `Leave “${roomName}”?`],
    ban: ['Ban member', `Ban ${memberName} from this room and prevent rejoining?`],
    remove: ['Remove member', `Remove ${memberName} from this room?`],
  }
  const choices: Removal[] = member ? ['remove', 'ban'] : admin ? ['leave', 'delete'] : ['leave']
  const failure = command.error && <p role="alert">{command.error.message}</p>
  if (confirm) return <>
    <SheetConfirm busy={busy} label={warnings[confirm][0]} cancel={() => { command.reset(); setConfirm(undefined) }}
      confirm={() => command.mutate(confirm)}>{warnings[confirm][1]}</SheetConfirm>
    {failure}
  </>
  return <>
    {member ? <div className="flex items-center gap-2">
      <Icon name={icon(member.id)} /><strong>{member.name}</strong>
      {member.role && <span className={aqua.caption}>{member.role === 'admin' ? 'Admin' : 'Member'}</span>}
    </div> : room && <SheetSection title="Room details" detail={role}>
      {admin ? <>
        <form className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2" onSubmit={event => {
          event.preventDefault()
          if (canSave && !busy) command.mutate({ name: name.trim() })
        }}>
          <Field label="Room name">
            <Input {...searchField} aria-label="Room name" maxLength={100} value={name} onValueChange={setName} disabled={busy} />
          </Field>
          <Key type="submit" primary disabled={busy || !canSave}>Save</Key>
        </form>
        {canUpload && <PhotoInput label="Room photo" disabled={busy} onInvalidFile={issue => toast.error(issue)}
          onFileChange={file => { if (file) command.mutate({ file }) }} />}
      </> : <p>{room.name}</p>}
    </SheetSection>}
    {member ? <SheetActions>{children}</SheetActions> : children}
    {manageMember && <SheetSection title="Room role">
      <SheetActions><Key disabled={busy} onClick={() => command.mutate(member.role === 'admin' ? 'demote' : 'promote')}>
        {member.role === 'admin' ? 'Dismiss as admin' : 'Make admin'}
      </Key></SheetActions>
    </SheetSection>}
    {admin && room && (!member || manageMember) && ['call', 'screening'].includes(roomStatus(room)) &&
      <CallManagement key={member ? member.id : room.id} roomId={room.id} memberId={member && member.id} />}
    {room && (!member || manageMember) && <SheetSection title="Danger zone">
      <SheetActions>
        {choices.map(action => <DangerAction key={action} disabled={busy} onClick={() => setConfirm(action)}>
          {warnings[action][0]}
        </DangerAction>)}
      </SheetActions>
    </SheetSection>}
    {failure}
  </>
}

export function MemberFriendship({ id, contacts, refresh, choose }: Pick<ReturnType<typeof useFriends>, 'contacts' | 'refresh'> & {
  id: string; choose: Choose
}) {
  const relationship = contacts && contacts.relationships.get(id)
  const change = useMutation({
    mutationFn: () => relationship && relationship.kind === 'received' ? friendsApi.act('accept', relationship.requestId) : friendsApi.act('invite', id),
    onSettled: refresh,
  })
  if (!contacts) return <p>Loading friends…</p>
  if (relationship && relationship.kind === 'friend') return <Key primary onClick={() => choose('direct:' + id)}>Message</Key>
  if (relationship && relationship.kind === 'sent' || change.isSuccess) return <p role="status">{change.isSuccess && relationship && relationship.kind === 'received' ? 'Request accepted' : 'Request sent'}</p>
  return <>
    <Key primary disabled={change.isPending} onClick={() => change.mutate()}>
      {relationship && relationship.kind === 'received' ? 'Accept request' : 'Add friend'}
    </Key>
    {change.error && <p role="alert">{change.error.message}</p>}
  </>
}

export function CallManagement({ roomId, memberId }: { roomId: string; memberId?: string }) {
  const client = useQueryClient()
  const [confirm, setConfirm] = useState<string>()
  const call = useQuery({ ...moderation(roomId), retry: false })
  const change = useMutation({
    mutationFn: (action: 'mute' | 'unmute' | 'kick' | 'end-call') =>
      liveApi.manageCall(roomId, call.data!.id, action, memberId),
    onSuccess: async (_, action) => {
      setConfirm(undefined)
      await Promise.all([
        client.invalidateQueries({ queryKey: roomList.queryKey }),
        action !== 'end-call' && call.refetch(),
      ])
    },
  })
  if (call.isError) return <Key onClick={() => void call.refetch()}>Retry call status</Key>
  if (!call.data) return null
  const participant = call.data.participants.find(p => p.user_id === memberId)
  if (memberId && !participant) return null
  const busy = change.isPending || call.isFetching
  const label = memberId ? 'Remove from call' : 'End call for everyone'
  return <SheetSection title="Call" detail={!memberId ? call.data.browser ? 'Browser active' : 'Browser inactive' : undefined}>
    {confirm === call.data.id ? <SheetConfirm busy={busy} cancel={() => setConfirm(undefined)}
      confirm={() => change.mutate(memberId ? 'kick' : 'end-call')} label={'Confirm: ' + label}>{label}?</SheetConfirm>
      : <SheetActions>
        {participant && <Key disabled={busy} onClick={() => change.mutate(participant.is_muted ? 'unmute' : 'mute')}>
          {participant.is_muted ? 'Unmute in call' : 'Mute in call'}
        </Key>}
        <DangerAction disabled={busy} onClick={() => setConfirm(call.data!.id)}>{label}</DangerAction>
      </SheetActions>}
    {change.error && <p role="alert">{change.error.message}</p>}
  </SheetSection>
}
