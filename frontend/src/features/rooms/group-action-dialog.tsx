import { useRef } from 'react'
import { AltArrowRightIcon } from '@solar-icons/react/linear'
import {
  Dialog, DialogActions, DialogHeading,
  AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle,
} from '../../components/ui/dialog'
import { Button } from '../../components/ui/button'
import { Feedback } from '../../components/ui/feedback'
import { PersonIdentity } from '../../components/ui/person-row'
import type { LiveRoom } from './live-api'

export type GroupMember = { id: string; name: string; portrait?: string; role?: LiveRoom['role'] }
export type GroupAction =
  | { kind: 'choose-host' | 'leave' | 'delete' }
  | { kind: 'transfer' | 'transfer-and-leave' | 'remove'; member: GroupMember }

export function GroupActionDialog({ action, name, candidates, busy, error, close, choose, confirm }: {
  action: GroupAction
  name: string
  candidates: GroupMember[]
  busy: boolean
  error: string
  close: () => void
  choose: (member: GroupMember) => void
  confirm: () => void
}) {
  const cancel = useRef<HTMLButtonElement>(null)
  if (action.kind === 'choose-host') return <Dialog open closeOnOutsidePress={false}
    onOpenChange={open => { if (!open) close() }} initialFocus={() => cancel.current}
    className="shiba-dialog group-action-dialog" backdropClassName="group-action-backdrop">
    <DialogHeading title="Choose a new host before leaving" description={candidates.length
      ? 'Choose who will host the group after you leave.'
      : 'Invite another member before leaving so they can take over as host.'} />
    {candidates.length > 0 && <ul className="group-handoff-list">{candidates.map(member => <li key={member.id}>
      <Button variant="ghost" className="group-handoff-choice" onClick={() => choose(member)}>
        <PersonIdentity person={member} avatarSize="small" />
        <AltArrowRightIcon size={16} aria-hidden="true" />
      </Button>
    </li>)}</ul>}
    <DialogActions><Button ref={cancel} onClick={close}>Cancel</Button></DialogActions>
  </Dialog>

  const memberName = 'member' in action ? action.member.name : ''
  const copy = {
    transfer: [`Make ${memberName} the host?`, `${memberName} will manage the group. You’ll stay in the chat as a member.`, 'Transfer host'],
    'transfer-and-leave': ['Transfer host and leave?', `${memberName} will become the new host. The group and its messages stay available to the remaining members.`, 'Transfer and leave'],
    leave: [`Leave ${name}?`, 'You’ll lose access to this chat. The group stays available to the other members.', 'Leave group'],
    delete: [`Delete ${name}?`, 'This permanently deletes the group and its messages for everyone.', 'Delete group'],
    remove: [`Remove ${memberName}?`, 'They’ll lose access to this group chat.', 'Confirm removal'],
  }[action.kind]
  return <AlertDialog open dismissible={!busy} onOpenChange={open => { if (!open) close() }}>
    <AlertDialogBackdrop className="group-action-backdrop" />
    <AlertDialogContent className="shiba-dialog group-action-dialog" initialFocus={() => cancel.current} aria-busy={busy}>
      <AlertDialogTitle>{copy[0]}</AlertDialogTitle>
      <AlertDialogDescription>{copy[1]}</AlertDialogDescription>
      {error && <Feedback tone="error">{error}</Feedback>}
      <DialogActions>
        <AlertDialogClose render={<Button ref={cancel} disabled={busy} />}>Cancel</AlertDialogClose>
        <Button variant="primary" className={action.kind === 'delete' ? 'group-delete-confirm' : undefined}
          disabled={busy} onClick={confirm}>{busy ? 'Working…' : copy[2]}</Button>
      </DialogActions>
    </AlertDialogContent>
  </AlertDialog>
}
