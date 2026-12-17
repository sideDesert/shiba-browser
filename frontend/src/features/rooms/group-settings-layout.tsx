import type { MouseEventHandler, ReactNode, Ref } from 'react'
import { CrownIcon, Logout2Icon, TrashBinTrashIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'
import { PersonIdentity } from '../../components/ui/person-row'
import type { LiveRoom } from './live-api'

export function GroupSettingsOverview({ name, appearance }: { name: ReactNode; appearance: ReactNode }) {
  return <div className="group-settings-overview"><div className="group-settings-name">{name}</div>{appearance}</div>
}

export function GroupMemberRow({ person, self, children }: {
  person: { name: string; portrait?: string; role?: LiveRoom['role'] }
  self?: boolean
  children?: ReactNode
}) {
  return <li className="group-member-row" data-host={person.role === 'master' || undefined}>
    <div className="group-member-identity">
      <PersonIdentity person={person} avatarSize="small" />
      {self && <small>(you)</small>}
      {person.role === 'master' ? <span className="group-host-badge">
        <CrownIcon size={13} aria-hidden="true" />Host
      </span> : person.role === 'admin' && <small>Admin</small>}
    </div>
    {children && <div className="group-member-actions">{children}</div>}
  </li>
}

export function GroupSettingsFooter({ busy, leaveDisabled, onLeave, onDelete, leaveRef }: {
  busy?: boolean
  leaveDisabled?: boolean
  onLeave: () => void
  onDelete?: MouseEventHandler<HTMLElement>
  leaveRef?: Ref<HTMLButtonElement>
}) {
  return <footer className="group-settings-footer">
    <Button ref={leaveRef} variant="ghost" disabled={busy || leaveDisabled} onClick={onLeave}>
      <Logout2Icon size={16} aria-hidden="true" />Leave group
    </Button>
    {onDelete && <Button variant="ghost" tone="danger" disabled={busy} onClick={onDelete}>
      <TrashBinTrashIcon size={16} aria-hidden="true" />Delete group
    </Button>}
  </footer>
}
