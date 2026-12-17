import { Feedback } from '../../components/ui/feedback'
import { RoomInvite } from './room-invite'
import { RoomInviteQR } from './room-invite-qr'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/button'
import { CopyCodeButton } from '../../components/ui/copy-code-button'
import { Dialog, DialogActions, DialogClose, DialogHeading } from '../../components/ui/dialog'
import { Field } from '../../components/ui/field'
import { Input } from '../../components/ui/input'

export function RoomEntryForm({ mode, description, busy, error, onSubmit, maxLength }: {
  mode: 'create' | 'join'; description: string; busy?: boolean; error: string
  onSubmit: (value: string) => void; maxLength: number
}) {
  const [value, setValue] = useState('')
  const create = mode === 'create'
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (value.trim() && !busy) onSubmit(value.trim())
  }
  return <>
    <DialogHeading title={create ? 'Create a room' : 'Join by invite'} description={description} />
    <form onSubmit={submit}>
      <Field label={create ? 'Room name' : 'Invite code'}>
        <Input value={value} onValueChange={setValue} maxLength={maxLength} required disabled={busy} />
      </Field>
      {error && <Feedback tone="error">{error}</Feedback>}
      <DialogActions>
        <DialogClose disabled={busy}>Cancel</DialogClose>
        <Button variant="primary" type="submit" disabled={busy || !value.trim()}>
          {create ? (busy ? 'Creating…' : 'Create room') : (busy ? 'Joining…' : 'Join room')}
        </Button>
      </DialogActions>
    </form>
  </>
}

export function RoomInviteDialog({ open, onOpenChange, name, ...source }: {
  open: boolean; onOpenChange: (open: boolean) => void; name: string
} & ({ roomId: string } | { code: string })) {
  function content(code: string) {
    return <>
      {'roomId' in source && <RoomInviteQR code={code} />}
      <Input aria-label="Screening invite code" value={code} readOnly />
      <DialogActions>
        <DialogClose>Done</DialogClose>
        <CopyCodeButton key={code} value={code} />
      </DialogActions>
    </>
  }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogHeading title={'Invite to ' + name} description="Share this room code with someone you want to watch with." />
    {'code' in source ? content(source.code) : open && <RoomInvite key={source.roomId} roomId={source.roomId}>{content}</RoomInvite>}
  </Dialog>
}
