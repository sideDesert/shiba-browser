import { useRef } from 'react'
import {
  DialogActions,
  AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle,
} from '../../components/ui/dialog'
import { Button } from '../../components/ui/button'
import { Feedback } from '../../components/ui/feedback'
import type { LiveRoom } from './live-api'

export type GroupMember = { id: string; name: string; portrait?: string; role?: LiveRoom['role'] }
export type GroupAction =
  | { kind: 'leave' | 'delete' }
  | { kind: 'remove'; member: GroupMember }

export function GroupActionDialog({ action, name, busy, error, close, confirm }: {
  action: GroupAction
  name: string
  busy: boolean
  error: string
  close: () => void
  confirm: () => void
}) {
  const cancel = useRef<HTMLButtonElement>(null)
  const memberName = 'member' in action ? action.member.name : ''
  const copy = {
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
