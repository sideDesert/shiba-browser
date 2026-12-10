import { useState, type ReactNode } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Button } from '@ui-sdk/react/button'
import { Window } from '../../../shared/ui/window'
import type { CinemaRoom } from '../../cinema/cinema-data'
import { Cinema } from '../cinema/cinema'
import { sampleRooms } from '../cinema/cinema-data'
import { PrototypePicker } from '../prototype-picker'
import './app-concepts.css'

export function AppConcept({ title, variants, children }: {
  title: string
  variants: string[]
  children: (variant: number, openScreening: (room: CinemaRoom) => void) => ReactNode
}) {
  const { v = 1 } = useSearch({ from: '/playground' })
  const navigate = useNavigate({ from: '/playground' })
  const [display, setDisplay] = useState<'open' | 'minimized' | 'closed'>('open')
  const [maximized, setMaximized] = useState(false)
  const [screening, setScreening] = useState<CinemaRoom>()
  const [foreground, setForeground] = useState<'app' | 'cinema'>('app')
  const [cinemaMinimized, setCinemaMinimized] = useState(false)
  const index = v > 0 && v <= variants.length ? v - 1 : 0
  return <>
    {screening && <nav className="app-concept-switcher" aria-label="Prototype windows">
      <Button className="app-concept-button" aria-pressed={foreground === 'app' && display === 'open'}
        onClick={() => { setDisplay('open'); setForeground('app') }}>{title}</Button>
      <Button className="app-concept-button" aria-pressed={foreground === 'cinema' && !cinemaMinimized}
        onClick={() => { setCinemaMinimized(false); setForeground('cinema') }}>Cinema</Button>
    </nav>}
    <div className="app-concept-stage" data-foreground={foreground}>
      <Window title={title} className="app-concept-window" active={foreground === 'app'} maximized={maximized}
        hidden={display !== 'open'} onFocus={() => setForeground('app')} onClose={() => setDisplay('closed')}
        onMinimize={() => setDisplay('minimized')} onMaximize={() => setMaximized(current => !current)}>
        {display !== 'closed' && children(index, room => {
          setScreening(room)
          setCinemaMinimized(false)
          setForeground('cinema')
        })}
      </Window>
      {display !== 'open' && <Button className="app-concept-button" onClick={() => { setDisplay('open'); setForeground('app') }}>
        {display === 'closed' ? 'Open ' : 'Restore '}{title}
      </Button>}
      {screening && <div className="app-concept-cinema" hidden={cinemaMinimized}>
        <Cinema key={screening.id} initialRoomId={screening.id} initialRooms={[
          screening, ...sampleRooms.filter(room => room.id !== screening.id),
        ]} active={foreground === 'cinema'} onFocus={() => setForeground('cinema')}
          onMinimize={() => { setCinemaMinimized(true); setForeground('app') }}
          onClose={() => { setScreening(undefined); setForeground('app') }} />
      </div>}
    </div>
    <PrototypePicker names={variants} index={index} onSelect={next => {
      setDisplay('open')
      void navigate({ search: previous => ({ ...previous, v: next + 1 }), replace: true, resetScroll: false })
    }} />
  </>
}

export function Avatar({ name, portrait }: { name: string; portrait?: string }) {
  const [failed, setFailed] = useState(false)
  return <span className="app-concept-avatar" aria-hidden="true">
    {portrait && !failed ? <img src={'/assets/prototypes/room-layouts/' + portrait + '.webp'} alt="" onError={() => setFailed(true)} />
      : Array.from(name).slice(0, 2).join('').toLocaleUpperCase()}
  </span>
}
