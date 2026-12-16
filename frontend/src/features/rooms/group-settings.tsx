import { useRouteContext } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/button'
import { Avatar } from '../../components/ui/avatar'
import { Feedback } from '../../components/ui/feedback'
import { Field } from '../../components/ui/field'
import { Input } from '../../components/ui/input'
import { InviteCodeField } from '../../components/ui/invite-code-field'
import { PersonRowsSkeleton } from '../../components/ui/person-rows-skeleton'
import { PersonRow } from '../../components/ui/person-row'
import { uploadPicture } from '../images/upload-picture'
import { liveApi, type LiveRoom } from './live-api'
import { AddRoomFriends } from './add-room-friends'
import { GroupAppearance } from './group-appearance'
import { MemberRemoval } from './member-removal'
import { RoomInviteQR } from './room-invite-qr'

export type RoomChanges = Partial<Pick<LiveRoom, 'name' | 'portrait' | 'memberCount'>>

type Members = Awaited<ReturnType<typeof liveApi.roomMembers>>

export function GroupSettings({ room, onSaved, background, inviting, onInvite }: {
  room: LiveRoom; onSaved: (id: string, changes: RoomChanges) => void; background: { image: string; open: () => void }
  inviting: boolean; onInvite: () => void
}) {
  const [name, setName] = useState(room.name)
  const [members, setMembers] = useState<Members>()
  const [confirm, setConfirm] = useState('')
  const [pending, setPending] = useState<'save' | 'photo' | 'remove' | 'promote'>()
  const busy = Boolean(pending)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const [revision, setRevision] = useState(0)
  const canUploadPictures = useRouteContext({ from: '/_desktop', select: context => context.session.canUploadPictures })
  const editable = room.role !== 'member'

  useEffect(() => {
    const request = new AbortController()
    setFailed(false)
    liveApi.roomMembers(room.id, request.signal).then(result => {
      if (!request.signal.aborted) setMembers(result)
    }).catch(() => { if (!request.signal.aborted) setFailed(true) })
    return () => request.abort()
  }, [room.id, revision])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !name.trim()) return
    setPending('save')
    setStatus('')
    try {
      await liveApi.updateRoom(room.id, { name: name.trim() })
      setName(name.trim())
      onSaved(room.id, { name: name.trim() })
      setStatus('Group name saved.')
    } catch (issue) { setStatus(issue instanceof Error ? issue.message : 'Couldn’t update the group.') }
    finally { setPending(undefined) }
  }

  async function changePhoto(file: File | undefined) {
    if (!file || busy) return
    setPending('photo')
    setStatus('')
    try {
      const portrait = await uploadPicture(file)
      await liveApi.updateRoom(room.id, { portrait })
      onSaved(room.id, { portrait })
      setStatus('Group photo updated.')
    } catch (issue) { setStatus(issue instanceof Error ? issue.message : 'Couldn’t change the photo.') }
    finally { setPending(undefined) }
  }

  async function remove(id: string) {
    if (busy || !members) return
    setPending('remove')
    setStatus('')
    try {
      await liveApi.removeMember(room.id, id)
      const next = members.filter(person => person.id !== id)
      setMembers(next)
      setConfirm('')
      onSaved(room.id, { memberCount: next.length })
      setStatus('Member removed.')
    } catch (issue) { setStatus(issue instanceof Error ? issue.message : 'Couldn’t remove member.') }
    finally { setPending(undefined) }
  }

  async function promote(person: Members[number]) {
    if (busy || room.role !== 'master' || person.role !== 'member') return
    setPending('promote')
    setStatus('')
    setConfirm('')
    try {
      await liveApi.promoteMember(room.id, person.id)
      setMembers(current => current && current.map(member => member.id === person.id ? { ...member, role: 'admin' } : member))
      setStatus(person.name + ' can now host screenings.')
    } catch (issue) { setStatus(issue instanceof Error ? issue.message : 'Couldn’t make this member an admin.') }
    finally { setPending(undefined) }
  }

  const loadStatus = failed ? <Feedback tone="error" onRetry={() => setRevision(n => n + 1)}>Couldn’t load members.</Feedback> :
    !members ? <PersonRowsSkeleton label="Loading members…" /> : undefined
  if (inviting) return <>
    <h2>Invite friends</h2>
    {loadStatus ?? <AddRoomFriends roomId={room.id} inviteCode={room.inviteCode}
      members={new Set((members ?? []).map(person => person.id))} onAdded={() => setRevision(n => n + 1)} />}
    <InviteCodeField code={room.inviteCode} /><RoomInviteQR code={room.inviteCode}/>
  </>
  return <>
    <h2>Group settings</h2>
    <GroupAppearance avatar={<Avatar name={room.name} src={room.portrait} colorKey={room.id} group />}
      background={background} changePhoto={editable && canUploadPictures ? changePhoto : undefined} onInvalidFile={setStatus} disabled={busy} />
    {editable ? <form className="group-name" onSubmit={save}>
      <Field label="Group name"><Input value={name} onValueChange={setName} required maxLength={100} disabled={busy}/></Field>
      <Button type="submit" disabled={busy || !name.trim() || name.trim() === room.name}>{pending === 'save' ? 'Saving…' : 'Save'}</Button>
    </form> : <h3>{room.name}</h3>}
    <div className="group-members-heading"><h3>Members{members && ' · ' + members.length}</h3>
      <Button size="compact" onClick={onInvite} disabled={busy}>Invite friends</Button></div>
    {loadStatus}
    {members && <ul>{members && members.map(person => <PersonRow key={person.id} person={person}>
      {person.role === 'master' ? <small>Owner</small> : person.role === 'admin' && <small>Admin</small>}
      {(person.role === 'master' || person.role === 'admin') &&
        <span className="whitespace-nowrap rounded-sm bg-(--accent) px-1.5 py-0.5 text-[11px] font-medium text-(--button-primary-default-text)">Can host</span>}
      {room.role === 'master' && person.role === 'member' && confirm !== person.id &&
        <Button size="compact" aria-label={'Make admin: ' + person.name} disabled={busy} onClick={() => void promote(person)}>Make admin</Button>}
      {editable && (person.role === 'member' || (person.role === 'admin' && room.role === 'master')) &&
        <MemberRemoval person={person} confirming={confirm} setConfirming={setConfirm} busy={busy} removing={pending === 'remove'} onRemove={() => void remove(person.id)} />}
    </PersonRow>)}</ul>}
    {pending === 'photo' && <Feedback>Uploading group photo…</Feedback>}
    {status && <Feedback>{status}</Feedback>}
  </>
}
