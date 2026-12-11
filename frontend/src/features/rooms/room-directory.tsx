import { ActionGroup, Toolbar } from '../../components/ui/toolbar'
import { AddIcon, AltArrowRightIcon, LinkIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'
import { Avatar } from '../../components/ui/avatar'
import { SearchField } from '../../components/ui/search-field'
import './room-directory.css'

type ToolbarProps = { query: string; onSearch: (value: string) => void; onJoin: () => void; onCreate: () => void }

export function RoomDirectoryToolbar({ query, onSearch, onJoin, onCreate }: ToolbarProps) {
  return <Toolbar as="header" className="rooms-app-toolbar">
    <SearchField aria-label="Find a room" value={query} onValueChange={onSearch} />
    <ActionGroup>
      <Button onClick={onJoin}><LinkIcon size={15} aria-hidden="true" />Join by invite</Button>
      <Button variant="primary" onClick={onCreate}><AddIcon size={15} aria-hidden="true" />New room</Button>
    </ActionGroup>
  </Toolbar>
}

type RoomCardProps = {
  name: string
  cover: string
  description: string
  portrait?: string
  featured?: boolean
  selected?: boolean
  onOpen: () => void
}

export function RoomCard({ name, cover, description, portrait, featured, selected, onOpen }: RoomCardProps) {
  return <Button variant="unstyled" className="rooms-app-card" data-featured={featured || undefined}
    aria-label={'Open ' + name} aria-pressed={selected} onClick={onOpen}>
    <span className="rooms-app-art" data-cover={cover} />
    <span className="rooms-app-card-label"><span className="flex items-center gap-2">
      {portrait && <Avatar name={name} src={portrait} group />}{name}
    </span><small>{description}</small></span>
    <AltArrowRightIcon size={15} aria-hidden="true" />
  </Button>
}
