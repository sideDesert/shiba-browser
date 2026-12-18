import { WindowHeader } from '../../components/ui/window'
import { ActionGroup, Toolbar } from '../../components/ui/toolbar'
import { AddIcon, AltArrowRightIcon, LinkIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'
import { Avatar } from '../../components/ui/avatar'
import { SearchField } from '../../components/ui/search-field'
import { Skeleton, SkeletonBlock } from '../../components/ui/skeleton'
import './room-directory.css'

type ToolbarProps = { query: string; onSearch: (value: string) => void; onJoin: () => void; onCreate: () => void }

export function RoomDirectoryToolbar({ query, onSearch, onJoin, onCreate }: ToolbarProps) {
  return <WindowHeader>
    <Toolbar size="actions" className="rooms-app-toolbar">
      <SearchField aria-label="Find a room" value={query} onValueChange={onSearch} />
      <ActionGroup>
        <Button size="toolbar" onClick={onJoin}><LinkIcon size={15} aria-hidden="true" />Join by invite</Button>
        <Button size="toolbar" variant="primary" onClick={onCreate}><AddIcon size={15} aria-hidden="true" />New room</Button>
      </ActionGroup>
    </Toolbar>
  </WindowHeader>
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
  return <Button variant="unstyled" size="card" className="rooms-app-card" data-featured={featured || undefined}
    aria-label={'Open ' + name} aria-pressed={selected} onClick={onOpen}>
    <span className="rooms-app-art" data-cover={cover} />
    <span className="rooms-app-card-label"><span className="flex items-center gap-2">
      {portrait && <Avatar name={name} src={portrait} group />}{name}
    </span><small>{description}</small></span>
    <AltArrowRightIcon size={15} aria-hidden="true" />
  </Button>
}


export function RoomCardsSkeleton({ featured }: { featured: boolean }) {
  return <Skeleton label="Loading your rooms…" className="col-span-full"
    artClassName="grid grid-cols-2 gap-2">
    {['w-36', 'w-24', 'w-28'].map((width, index) => {
      const hero = featured && index === 0
      return <div key={width} className={'overflow-hidden rounded-lg border border-(--rim) ' + (hero ? 'col-span-full flex min-h-[126px] items-end bg-(--skeleton-subtle-background)' : 'bg-(--chrome)')}>
        {!hero && <SkeletonBlock className="h-[52px] rounded-none" />}
        <div className="grid gap-1.5 px-2.5 py-3">
          <SkeletonBlock className={'h-2.5 max-w-full ' + width} />
          <SkeletonBlock className="h-2 w-14 max-w-full" />
        </div>
      </div>
    })}
  </Skeleton>
}
