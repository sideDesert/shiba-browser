import { Label } from '../../src/components/ui/field'
import { useRef, useState } from 'react'
import {
  Dialog, DialogActions, DialogHeading,
  AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle,
} from '../../src/components/ui/dialog'
import { AltArrowRightIcon } from '@solar-icons/react/linear/alt-arrow-right'
import { CheckIcon } from '@solar-icons/react/linear/check'
import { Avatar } from '../../src/components/ui/avatar'
import { Button } from '../../src/components/ui/button'
import { Input } from '../../src/components/ui/input'
import { wallpapers, wallpaperImage, type Person, type SettingsProps, type Task, type Wallpaper } from './sections'

export const friends = [
  { id: 'nina', name: 'Nina Patel' },
  { id: 'elliot', name: 'Elliot Park' },
]

type TaskProps = {
  task: Task
  settings: SettingsProps
  close: () => void
  transfer: (person: Person, leave: boolean) => void
  end: (outcome: 'left' | 'deleted') => void
  rename: (name: string) => void
  changeWallpaper: (wallpaper: Wallpaper) => void
  invite: (person: Person) => void
}

export function TaskDialog({ task, settings, close, transfer, end, rename, changeWallpaper, invite }: TaskProps) {
  const [draft, setDraft] = useState(settings.name)
  const cancel = useRef<HTMLButtonElement>(null)
  const name = useRef<HTMLInputElement>(null)
  const { kind } = task
  const leaveAfterTransfer = kind === 'confirm-transfer-leave'
  const deleting = kind === 'delete'

  if ('person' in task || task.kind === 'leave' || task.kind === 'delete') {
    const title = 'person' in task
      ? `${leaveAfterTransfer ? 'Transfer host and leave?' : `Make ${task.person.name} the host?`}`
      : deleting ? `Delete ${settings.name}?` : `Leave ${settings.name}?`
    const description = 'person' in task
      ? leaveAfterTransfer ? `${task.person.name} will become the new host. The group and its messages stay available to the remaining members.`
        : `${task.person.name} will manage the group. You’ll stay in the chat as a member.`
      : deleting ? 'This permanently deletes the group and its messages for everyone.'
        : 'You’ll lose access to this chat. The group stays available to the other members.'
    return <AlertDialog open onOpenChange={(open, details) => {
      if (open) return
      close()
      if (details.returnValue !== 'confirm') return
      if ('person' in task) transfer(task.person, leaveAfterTransfer)
      else end(deleting ? 'deleted' : 'left')
    }}>
      <AlertDialogBackdrop className="task-backdrop" />
      <AlertDialogContent className="shiba-dialog task-dialog" initialFocus={() => cancel.current}>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
        <DialogActions>
          <AlertDialogClose render={<Button ref={cancel} />}>Cancel</AlertDialogClose>
          <AlertDialogClose value="confirm" render={<Button variant="primary" className={deleting ? 'delete-confirm' : undefined} />}>
            {deleting ? 'Delete group' : leaveAfterTransfer ? 'Transfer and leave' : kind === 'leave' ? 'Leave group' : 'Transfer host'}
          </AlertDialogClose>
        </DialogActions>
      </AlertDialogContent>
    </AlertDialog>
  }

  const titles = {
    transfer: 'Choose a new host',
    'transfer-leave': 'Choose a new host before leaving',
    invite: 'Invite friends',
    name: 'Rename group',
    wallpaper: 'Chat background',
  }
  const choosingHost = kind === 'transfer' || kind === 'transfer-leave'
  const remainingFriends = friends.filter(person => !settings.members.some(member => member.id === person.id))
  return <Dialog open onOpenChange={open => { if (!open) close() }}
    className="shiba-dialog task-dialog" backdropClassName="task-backdrop"
    initialFocus={() => kind === 'name' ? name.current : cancel.current}>
    <DialogHeading title={titles[task.kind]} description={choosingHost
      ? 'Select a member to review the handoff.'
      : kind === 'wallpaper' ? 'This background is only visible to you.' : undefined} />
    {choosingHost && <div className="choice-list">
      {settings.members.filter(person => person.id !== settings.host.id).map(person => <Button key={person.id}
        variant="ghost" className="choice-row" onClick={() => settings.request({
          kind: kind === 'transfer-leave' ? 'confirm-transfer-leave' : 'confirm-transfer', person,
        })}>
        <Avatar name={person.name} size="small" colorKey={person.id} />{person.name}
        <AltArrowRightIcon size={16} aria-hidden="true" />
      </Button>)}
      {settings.members.length === 1 && <p>Invite a member before transferring the host role.</p>}
    </div>}
    {kind === 'invite' && <div className="choice-list">
      {remainingFriends.map(person => <div className="invite-row" key={person.id}>
        <Avatar name={person.name} size="small" colorKey={person.id} />
        <span>{person.name}</span>
        <Button size="compact" aria-label={`Invite ${person.name}`} onClick={() => invite(person)}>Invite</Button>
      </div>)}
      {!remainingFriends.length && <p>All your friends are in this group.</p>}
    </div>}
    {kind === 'wallpaper' && <div className="wallpaper-choices">
      {(Object.keys(wallpapers) as Wallpaper[]).map(wallpaper => <Button key={wallpaper}
        variant="unstyled" className="wallpaper-choice" aria-pressed={wallpaper === settings.wallpaper} onClick={() => changeWallpaper(wallpaper)}>
        <span className="wallpaper-thumbnail" style={{ backgroundImage: wallpaperImage(wallpaper) }}>
          {wallpaper === settings.wallpaper && <CheckIcon size={18} aria-hidden="true" />}
        </span>{wallpapers[wallpaper]}
      </Button>)}
    </div>}
    {kind === 'name' ? <form onSubmit={event => {
      event.preventDefault()
      if (draft.trim()) rename(draft.trim())
    }}>
      <Label htmlFor="group-name">Group name</Label>
      <Input id="group-name" ref={name} value={draft} onValueChange={setDraft} maxLength={100} required />
      <DialogActions>
        <Button ref={cancel} onClick={close}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={!draft.trim() || draft.trim() === settings.name}>Save</Button>
      </DialogActions>
    </form> : <DialogActions><Button ref={cancel} onClick={close}>{choosingHost ? 'Cancel' : 'Done'}</Button></DialogActions>}
  </Dialog>
}
