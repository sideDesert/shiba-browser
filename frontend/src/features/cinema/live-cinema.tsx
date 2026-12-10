import { SearchField } from '../../shared/ui/search-field'
import { useEffect, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { liveApi, type LiveRoom } from '../rooms/live-api'
import { cinemaSearchKey, type CinemaRoom, type Wallpaper } from './cinema-data'
import { Highlights } from './highlights'
import { Roster } from './roster'
import type { ScreeningAction } from '../rooms/screening-intent'
import './cinema.css'

const artwork: Wallpaper[] = ['harbor', 'hillside', 'rain-garden']

function directoryRoom(room: LiveRoom): CinemaRoom {
  const artworkIndex = Array.from(room.id).reduce((sum, character) => sum + character.charCodeAt(0), 0) % artwork.length
  return {
    id: room.id,
    name: room.name,
    invite: room.inviteCode,
    members: [],
    memberCount: room.memberCount,
    canStart: room.role === 'master',
    wallpaper: artwork[artworkIndex],
    screening: room.screeningViewers === undefined ? null : { title: '', viewers: [], viewerCount: room.screeningViewers },
  }
}

export function LiveCinema({ visible, refresh: refreshEnabled, onScreening, returnToScreening, openRooms }: {
  visible: boolean
  refresh: boolean
  onScreening: (roomId: string, action: ScreeningAction) => void
  openRooms: () => void
  returnToScreening?: () => void
}) {
  const [rooms, setRooms] = useState<LiveRoom[]>()
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  useEffect(() => {
    if (!visible || !refreshEnabled) return
    const request = new AbortController()
    let refreshing = false
    async function refresh() {
      if (refreshing) return
      refreshing = true
      try {
        const result = await liveApi.listRooms(request.signal)
        if (!request.signal.aborted) { setRooms(result); setLoadError(false) }
      } catch {
        if (!request.signal.aborted) setLoadError(true)
      } finally { refreshing = false }
    }
    void refresh()
    const interval = window.setInterval(() => { if (!document.hidden) void refresh() }, 12000)
    return () => { request.abort(); window.clearInterval(interval) }
  }, [visible, refreshEnabled, attempt])

  const searchTerm = cinemaSearchKey(query)
  const Home = searchFocused || searchTerm ? Roster : Highlights
  const visibleRooms = (rooms ?? []).filter(room => cinemaSearchKey(room.name).includes(searchTerm)).map(directoryRoom)
  return <div className="cinema-app" hidden={!visible} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setSearchFocused(false)
  }}>
    <header className="cinema-toolbar shiba-toolbar">
      <SearchField className="cinema-search" value={query} aria-label="Search your rooms"
                      placeholder="Search your rooms" onFocus={() => setSearchFocused(true)} onValueChange={setQuery} />
      <div className="cinema-toolbar-actions">
        {returnToScreening && <Button className="cinema-button" onClick={returnToScreening}>Return to screening</Button>}
      </div>
    </header>
    {rooms && loadError && <p className="cinema-refresh-status" role="status">Room activity may be out of date.</p>}
    <div className="cinema-directory">
      <div className="cinema-directory-main">
        {visibleRooms.length > 0
          ? <Home rooms={visibleRooms} searchTerm={searchTerm} activeRoomId={null} loadPeople={liveApi.cinemaPeople}
              onScreening={room => onScreening(room.id, room.screening ? 'join' : 'start')} />
          : <section className="cinema-no-results" aria-label="Cinema rooms">
            {!rooms && loadError
              ? <><p role="alert">Couldn’t load your rooms.</p><Button className="cinema-button" onClick={() => setAttempt(attempt + 1)}>Retry</Button></>
              : !rooms
                ? <p role="status">Loading your rooms…</p>
                : searchTerm && rooms.length > 0
                  ? <><h2>No matching rooms</h2><Button className="cinema-button" onClick={() => setQuery('')}>Clear search</Button></>
                  : <><h2>No rooms yet</h2><p>Create or join a room to watch together.</p><Button className="cinema-button" onClick={openRooms}>Open Rooms</Button></>}
          </section>}
      </div>
    </div>
  </div>
}
