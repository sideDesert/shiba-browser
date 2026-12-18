import { WindowContent, WindowHeader } from '../../components/ui/window'
import { Toolbar } from '../../components/ui/toolbar'
import { useState } from 'react'
import { AltArrowLeftIcon, CopyIcon, MagnifierIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'
import { Skeleton, SkeletonBlock } from '../../components/ui/skeleton'
import { Feedback } from '../../components/ui/feedback'
import { IconTooltipButton } from '../../components/ui/icon-tooltip-button'
import { SearchField } from '../../components/ui/search-field'
import { cinemaSearchKey } from './cinema-data'
import type { CinemaHomeProps } from './cinema-room'
import { Highlights } from './highlights'
import { Roster } from './roster'
import './cinema.css'

export function CinemaTitleActions({ onBack, onInvite }: { onBack: () => void; onInvite?: () => void }) {
  return <>
    <IconTooltipButton aria-label="Back to Cinema" tooltipSide="bottom" onClick={onBack}><AltArrowLeftIcon size={15} /></IconTooltipButton>
    {onInvite && <IconTooltipButton aria-label="Invite" tooltipSide="bottom" onClick={onInvite}><CopyIcon size={14} /></IconTooltipButton>}
  </>
}

function CinemaRoomsSkeleton({ roster }: { roster: boolean }) {
  const widths = ['w-28', 'w-20', 'w-24']
  return <Skeleton label="Loading your rooms…" artClassName={roster ? 'cinema-roster' : 'cinema-home-highlights'}>
    <section>
      <SkeletonBlock className="mb-2 h-2.5 w-20" />
      {roster ? <ul>{widths.map(width => <li key={width}>
        <SkeletonBlock className="aspect-[1.35]" />
        <div className="grid gap-1.5">
          <SkeletonBlock className={'h-2.5 max-w-full ' + width} /><SkeletonBlock className="h-2 w-14" />
        </div>
      </li>)}</ul> : <div className="cinema-card-grid">{widths.map(width => <div className="cinema-highlight-card" key={width}>
        <SkeletonBlock className="min-h-[clamp(72px,11cqi,120px)] rounded-none" />
        <div className="cinema-highlight-content">
          <div className="grid min-w-0 gap-1.5"><SkeletonBlock className={'h-2.5 max-w-full ' + width} />
            <SkeletonBlock className="h-2 w-14" /></div>
          <SkeletonBlock className="size-7 rounded-md" />
        </div>
      </div>)}</div>}
    </section>
  </Skeleton>
}

type DirectoryProps = Omit<CinemaHomeProps, 'rooms' | 'searchTerm'> & {
  rooms?: CinemaHomeProps['rooms']
  hidden?: boolean
  loadError?: boolean
  retry?: () => void
  onOpenRooms?: () => void
  onReturn?: () => void
}

export function CinemaDirectory({ rooms, hidden, loadError, retry, onOpenRooms, onReturn, ...actions }: DirectoryProps) {
  const [query, setQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const term = cinemaSearchKey(query)
  const visible = term && rooms ? rooms.filter(room => cinemaSearchKey(room.name).includes(term)) : rooms
  const View = searchFocused || term ? Roster : Highlights
  const empty = rooms && !rooms.length
  return <div className="cinema-app" hidden={hidden} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setSearchFocused(false)
  }}>
    <WindowHeader>
      <Toolbar size="actions" className="cinema-toolbar">
        {empty && !onOpenRooms ? <h1>Cinema</h1> : <div className="cinema-search"><SearchField value={query}
          aria-label="Search your rooms" onFocus={() => setSearchFocused(true)} onValueChange={setQuery} /></div>}
        {onReturn && <div className="cinema-toolbar-actions"><Button onClick={onReturn}>Return to screening</Button></div>}
      </Toolbar>
    </WindowHeader>
    {rooms && loadError && <Feedback size="banner" className="cinema-refresh-status">Room activity may be out of date.</Feedback>}
    {empty ? <WindowContent className="cinema-empty" role="region" aria-label="Cinema rooms">
      <div className="cinema-room-art" data-wallpaper="rain-garden" />
      <h2>No rooms yet</h2><p>Create or join a room to watch together.</p>
      {onOpenRooms && <Button onClick={onOpenRooms}>Open Rooms</Button>}
    </WindowContent> : <WindowContent className="cinema-directory-main">
      {visible && visible.length > 0 ? <View rooms={visible} searchTerm={term} {...actions} />
        : !rooms && !loadError ? <CinemaRoomsSkeleton roster={View === Roster} />
        : <section className="cinema-no-results" aria-label={rooms ? 'No matching rooms' : 'Cinema rooms'}>
          {!rooms ? <Feedback tone="error" onRetry={retry}>Couldn’t load your rooms.</Feedback>
            : <><MagnifierIcon size={24} aria-hidden="true" /><h2>No matching rooms</h2>
              <p>Try another room name.</p><Button onClick={() => setQuery('')}>Clear search</Button></>}
        </section>}
    </WindowContent>}
  </div>
}
