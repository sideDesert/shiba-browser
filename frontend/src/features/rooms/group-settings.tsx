import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { roomMembers } from './use-live-room-list'
import { useRouteContext } from '@tanstack/react-router'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../components/ui/menu'
import { MenuDotsIcon, PenIcon, UserPlusIcon } from '@solar-icons/react/linear'
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/button'
import { Avatar } from '../../components/ui/avatar'
import { Feedback } from '../../components/ui/feedback'
import { toast } from '../../components/ui/toast'
import { Field } from '../../components/ui/field'
import { Input } from '../../components/ui/input'
import { PersonRowsSkeleton } from '../../components/ui/person-rows-skeleton'
import { uploadPicture } from '../images/upload-picture'
import { liveApi, type LiveRoom } from './live-api'
import { GroupAppearance } from './group-appearance'
import { GroupActionDialog, type GroupAction, type GroupMember } from './group-action-dialog'
import { GroupMemberRow, GroupSettingsFooter, GroupSettingsOverview } from './group-settings-layout'
import { InviteFriendsPanel } from './room-invite'

export type RoomChanges = Partial<Pick<LiveRoom, 'name' | 'portrait' | 'memberCount' | 'role'>>

export function GroupSettings({ room, userId, onSaved, onRemoved, background, inviting, onInvite }: {
  room: LiveRoom
  userId?: string
  onSaved: (id: string, changes: RoomChanges) => void
  onRemoved: (id: string, outcome: 'left' | 'deleted') => void
  background: { image: string; open: () => void }
  inviting: boolean
  onInvite: () => void
}) {
  const [name, setName] = useState(room.name)
  const [editingName, setEditingName] = useState(false)
  const client = useQueryClient()
  const query = roomMembers(room.id)
  const { data: members, isError: failed, refetch } = useQuery(query)
  const setMembers = (change: GroupMember[] | undefined | ((old?: GroupMember[]) => GroupMember[] | undefined)) =>
    client.setQueryData(query.queryKey, change)
  const { mutateAsync: changeGroup } = useMutation({
    mutationFn: (action: () => Promise<void>) => action(),
  })
  const upload = useMutation({ mutationFn: uploadPicture })
  const [action, setAction] = useState<GroupAction>()
  const [pending, setPending] = useState<'save' | 'photo' | 'promote' | 'confirm'>()
  const [issue, setIssue] = useState('')
  const [status, setStatus] = useState('')
  const leaveButton = useRef<HTMLButtonElement>(null)
  const actionTrigger = useRef<HTMLElement | null>(null)
  const renameButton = useRef<HTMLButtonElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (editingName && nameInput.current) nameInput.current.focus()
  }, [editingName])
  const canUploadPictures = useRouteContext({ from: '/_desktop', select: context => context.session.canUploadPictures })
  const isHost = room.role === 'master'
  const editable = room.role !== 'member'
  const busy = Boolean(pending)

  const acceptMembers = useEffectEvent((next: GroupMember[]) => {
    const own = next.find(person => person.id === userId)
    const ownRole = own && own.role
    if (ownRole && ownRole !== room.role) onSaved(room.id, { role: ownRole })
  })

  useEffect(() => { if (members) acceptMembers(members) }, [members])

  function openAction(next: GroupAction, trigger?: HTMLElement) {
    actionTrigger.current = trigger ?? null
    setIssue('')
    setAction(next)
  }

  function closeAction(restore = true) {
    setAction(undefined)
    setIssue('')
    if (restore) requestAnimationFrame(() => {
      const trigger = actionTrigger.current
      const target = trigger && trigger.isConnected ? trigger : leaveButton.current
      if (target) target.focus()
    })
  }

  function closeName() {
    setEditingName(false)
    requestAnimationFrame(() => { if (renameButton.current) renameButton.current.focus() })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = name.trim()
    if (busy || !next || next === room.name) return
    setPending('save')
    setStatus('')
    try {
      await changeGroup(() => liveApi.updateRoom(room.id, { name: next }))
      onSaved(room.id, { name: next })
      closeName()
      toast.success('Group name saved.')
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Couldn’t update the group.') }
    finally { setPending(undefined) }
  }

  async function changePhoto(file: File | undefined) {
    if (!file || busy) return
    setPending('photo')
    setStatus('')
    try {
      const portrait = await upload.mutateAsync(file)
      await changeGroup(() => liveApi.updateRoom(room.id, { portrait }))
      onSaved(room.id, { portrait })
      setStatus('Group photo updated.')
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Couldn’t change the photo.') }
    finally { setPending(undefined) }
  }

  async function promote(person: GroupMember) {
    if (busy || !isHost || person.role !== 'member') return
    setPending('promote')
    setStatus('')
    try {
      await changeGroup(() => liveApi.promoteMember(room.id, person.id))
      setMembers(current => current && current.map(member => member.id === person.id ? { ...member, role: 'admin' } : member))
      setStatus(person.name + ' can now host screenings.')
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Couldn’t make this member an admin.') }
    finally { setPending(undefined) }
  }

  async function confirmAction() {
    if (!action || busy || action.kind === 'choose-host') return
    setPending('confirm')
    setIssue('')
    setStatus('')
    try {
      if (action.kind === 'delete') {
        await changeGroup(() => liveApi.deleteRoom(room.id))
        onRemoved(room.id, 'deleted')
      } else if (action.kind === 'leave' || action.kind === 'transfer-and-leave') {
        await changeGroup(() => liveApi.leaveRoom(room.id, 'member' in action ? action.member.id : undefined))
        onRemoved(room.id, 'left')
      } else if ('member' in action) {
        const { member } = action
        if (action.kind === 'transfer') {
          await changeGroup(() => liveApi.transferHost(room.id, member.id))
          onSaved(room.id, { role: 'member' })
          setMembers(current => current && current.map(person => person.id === member.id ? { ...person, role: 'master' }
            : person.role === 'master' ? { ...person, role: 'member' } : person))
          setStatus(member.name + ' is now the host.')
        } else {
          await changeGroup(() => liveApi.removeMember(room.id, member.id))
          const next = members && members.filter(person => person.id !== member.id)
          if (next) onSaved(room.id, { memberCount: next.length })
          setStatus('Member removed.')
        }
      }
      closeAction(action.kind === 'transfer' || action.kind === 'remove')
    } catch (error) {
      setIssue(error instanceof Error ? error.message : 'Couldn’t finish the group action.')
      void refetch()
    } finally { setPending(undefined) }
  }

  const loadStatus = failed ? <Feedback tone="error" onRetry={() => void refetch()}>Couldn’t load members.</Feedback> :
    !members ? <PersonRowsSkeleton label="Loading members…" /> : undefined
  if (inviting && editable) return <InviteFriendsPanel room={room} members={members} status={loadStatus} />

  const host = members && members.find(person => person.role === 'master')
  const candidates = (members ?? []).filter(person => person !== host && person.id !== userId)
  const roster = host && members ? [host, ...members.filter(person => person.id !== host.id)] : members
  const memberCount = members ? members.length : room.memberCount
  return <div className="group-settings-layout">
    <div className="group-settings-body">
      <GroupSettingsOverview name={<>
        {editable && <form className="group-name" inert={!editingName} onSubmit={save}>
          <Field label="Group name"><Input ref={nameInput} value={name} onValueChange={setName} required maxLength={100} disabled={busy}/></Field>
          <div className="group-name-actions">
            <Button size="compact" variant="ghost" disabled={busy} onClick={closeName}>Cancel</Button>
            <Button size="compact" type="submit" disabled={busy || !name.trim() || name.trim() === room.name}>Save</Button>
          </div>
        </form>}
        <div inert={editingName && editable}>
          <div className="group-settings-heading">
            <h3 dir="auto">{room.name}</h3>
            {editable && <Button ref={renameButton} variant="ghost" iconOnly size="compact" aria-label="Rename group" disabled={busy}
              onClick={() => { setName(room.name); setEditingName(true) }}><PenIcon size={15} aria-hidden="true" /></Button>}
          </div>
          {memberCount !== undefined && <p>{memberCount} {memberCount === 1 ? 'member' : 'members'}</p>}
        </div>
      </>} appearance={<GroupAppearance avatar={<Avatar size="profile" name={room.name} src={room.portrait} colorKey={room.id} group />}
        background={background} changePhoto={editable && canUploadPictures ? changePhoto : undefined} onInvalidFile={setStatus} disabled={busy} />} />
      <div className="group-members-heading">
        <h3>Members</h3>
        {editable && <Button size="compact" onClick={onInvite} disabled={busy}><UserPlusIcon size={15} aria-hidden="true" />Invite friends</Button>}
      </div>
      {loadStatus}
      {roster && <ul className="group-member-list">{roster.map(person => {
        const canRemove = person.id !== userId && (person.role === 'member' ? editable : person.role === 'admin' && isHost)
        return <GroupMemberRow key={person.id} person={person} self={person.id === userId}>
          {isHost && person.id !== userId && person.role !== 'master' &&
            <Button size="compact" variant="ghost" aria-label={'Make host: ' + person.name} disabled={busy}
              onClick={event => openAction({ kind: 'transfer', member: person }, event.currentTarget)}>Make host</Button>}
          {canRemove && <Menu>
            <MenuTrigger render={<Button variant="ghost" iconOnly size="compact" />} disabled={busy} aria-label={'More actions for ' + person.name}>
              <MenuDotsIcon size={16} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent data-size="compact" className="group-member-menu">
              {isHost && person.role === 'member' && <MenuItem onClick={() => void promote(person)}>Make admin</MenuItem>}
              <MenuItem onClick={() => openAction({ kind: 'remove', member: person })}>Remove member</MenuItem>
            </MenuContent>
          </Menu>}
        </GroupMemberRow>
      })}</ul>}
      {pending === 'photo' && <Feedback>Uploading group photo…</Feedback>}
      {status && <Feedback>{status}</Feedback>}
    </div>
    <GroupSettingsFooter busy={busy} leaveDisabled={isHost && !members} leaveRef={leaveButton}
      onLeave={() => openAction({ kind: isHost ? 'choose-host' : 'leave' }, leaveButton.current ?? undefined)}
      onDelete={isHost ? event => openAction({ kind: 'delete' }, event.currentTarget) : undefined} />
    {action && <GroupActionDialog key={action.kind} action={action} name={room.name} candidates={candidates}
      busy={busy} error={issue} close={() => closeAction()} choose={member => setAction({ kind: 'transfer-and-leave', member })}
      confirm={() => void confirmAction()} />}
  </div>
}
