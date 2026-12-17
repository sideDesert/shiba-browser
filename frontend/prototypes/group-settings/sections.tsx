import { AltArrowRightIcon } from '@solar-icons/react/linear/alt-arrow-right'
import { CrownIcon } from '@solar-icons/react/linear/crown'
import { Logout2Icon } from '@solar-icons/react/linear/logout-2'
import { TransferHorizontalIcon } from '@solar-icons/react/linear/transfer-horizontal'
import { TrashBinTrashIcon } from '@solar-icons/react/linear/trash-bin-trash'
import { UserPlusIcon } from '@solar-icons/react/linear/user-plus'
import { Avatar } from '../../src/components/ui/avatar'
import { Button } from '../../src/components/ui/button'
import { GroupAppearance } from '../../src/features/rooms/group-appearance'

export const wallpapers = {
  'rain-garden': 'Moonlit Garden',
  harbor: 'Quiet Harbor',
  hillside: 'Evening Hillside',
}
export type Wallpaper = keyof typeof wallpapers
export type Person = { id: string; name: string }
export type Task =
  | { kind: 'transfer' | 'transfer-leave' | 'leave' | 'delete' | 'invite' | 'name' | 'wallpaper' }
  | { kind: 'confirm-transfer' | 'confirm-transfer-leave'; person: Person }

export type SettingsProps = {
  name: string
  portrait?: string
  wallpaper: Wallpaper
  members: Person[]
  host: Person
  isHost: boolean
  request: (task: Task) => void
  upload: (file: File | undefined) => void
  announce: (text: string) => void
}

export function wallpaperImage(wallpaper: Wallpaper) {
  return `url('/assets/wallpapers/${wallpaper}-dark.webp')`
}

export function HostBadge() {
  return <span className="host-badge"><CrownIcon size={14} aria-hidden="true" />Host</span>
}

export function GroupIdentity({ settings, host = false, showPhoto = true }: {
  settings: SettingsProps; host?: boolean; showPhoto?: boolean
}) {
  return <div className="group-identity">
    {showPhoto && <Avatar group name={settings.name} src={settings.portrait} size="large" />}
    <div className="identity-label">
      <div className="identity-name">{settings.name}</div>
      <span className="identity-meta">
        {settings.members.length} members
        {host && <> · Hosted by {settings.isHost ? 'you' : settings.host.name}</>}
      </span>
    </div>
  </div>
}

export function HostCard({ settings }: { settings: SettingsProps }) {
  return <div className="host-card">
    <div className="person">
      <Avatar name={settings.host.name} colorKey={settings.host.id} />
      <div className="person-label">
        <HostBadge />
        <strong>{settings.host.name}{settings.isHost && <span className="you"> (you)</span>}</strong>
      </div>
    </div>
    {settings.isHost && <Button size="compact" onClick={() => settings.request({ kind: 'transfer' })}>
      <TransferHorizontalIcon size={15} aria-hidden="true" />Transfer host
    </Button>}
  </div>
}

export function Roster({ settings, hostInList = false, rowActions = false }: {
  settings: SettingsProps; hostInList?: boolean; rowActions?: boolean
}) {
  const others = settings.members.filter(person => person.id !== settings.host.id)
  const people = hostInList ? [settings.host, ...others] : others
  return <section className="roster" aria-labelledby="members-heading">
    <div className="section-heading">
      <h3 id="members-heading">{hostInList ? 'Members' : 'Other members'}</h3>
      <Button size="compact" onClick={() => settings.request({ kind: 'invite' })}>
        <UserPlusIcon size={16} aria-hidden="true" />Invite friends
      </Button>
    </div>
    <ul className="member-list">
      {people.map(person => <li key={person.id} data-host={person.id === settings.host.id || undefined}>
        <div className="person">
          <Avatar name={person.name} colorKey={person.id} size="small" />
          <span className="person-name">{person.name}{person.id === 'maya' && <span className="you"> (you)</span>}</span>
          {person.id === settings.host.id && <HostBadge />}
        </div>
        {rowActions && settings.isHost && person.id !== settings.host.id &&
          <Button size="compact" variant="ghost" aria-label={`Make host: ${person.name}`}
            onClick={() => settings.request({ kind: 'confirm-transfer', person })}>Make host</Button>}
      </li>)}
    </ul>
  </section>
}

export function Appearance({ settings }: { settings: SettingsProps }) {
  return <section className="appearance" aria-label="Appearance">
    <GroupAppearance avatar={<Avatar name={settings.name} src={settings.portrait} group />}
      background={{ image: wallpaperImage(settings.wallpaper), open: () => settings.request({ kind: 'wallpaper' }) }}
      changePhoto={settings.isHost ? settings.upload : undefined} onInvalidFile={settings.announce} />
  </section>
}

export function ManageActions({ settings, detailed = false }: { settings: SettingsProps; detailed?: boolean }) {
  const { isHost, request } = settings
  if (detailed) return <div className="management">
    {isHost && <ManageRow icon={<TransferHorizontalIcon size={19} />} title="Transfer host"
      description="Hand control of this group to another member."
      onClick={() => request({ kind: 'transfer' })} />}
    <ManageRow icon={<Logout2Icon size={19} />} title="Leave group"
      description={isHost ? 'Pick a new host and leave the group.' : 'Remove yourself from this conversation.'}
      onClick={() => request({ kind: isHost ? 'transfer-leave' : 'leave' })} />
    {isHost && <ManageRow icon={<TrashBinTrashIcon size={19} />} title="Delete group"
      description="Permanently delete this chat for everyone." danger onClick={() => request({ kind: 'delete' })} />}
  </div>
  return <footer className="settings-actions">
    <Button variant="ghost" onClick={() => request({ kind: isHost ? 'transfer-leave' : 'leave' })}>
      <Logout2Icon size={17} aria-hidden="true" />Leave group
    </Button>
    {isHost && <Button variant="ghost" tone="danger" onClick={() => request({ kind: 'delete' })}>
      <TrashBinTrashIcon size={17} aria-hidden="true" />Delete group
    </Button>}
  </footer>
}

function ManageRow({ icon, title, description, danger, onClick }: {
  icon: React.ReactNode; title: string; description: string; danger?: boolean; onClick: () => void
}) {
  return <Button variant="ghost" tone={danger ? 'danger' : undefined} className="manage-row" onClick={onClick}>
    <span className="manage-icon" aria-hidden="true">{icon}</span>
    <span className="manage-copy"><strong>{title}</strong><small>{description}</small></span>
    <AltArrowRightIcon size={17} aria-hidden="true" />
  </Button>
}
