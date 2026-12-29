import { useState, type ReactNode } from 'react'
import { VolumeCrossIcon, VolumeLoudIcon } from '@solar-icons/react/linear'
import { AnalogSlider } from '../../../components/ui/analog-slider'
import { useSoundPreference } from '../../../shared/audio/use-sound'
import { Key } from './parts'
import { SheetSection } from './sheets'

export type CallMenu = 'More controls' | 'Audio mixer' | 'Cameras'

export function MoreControls({ open, children }: { open: (menu: CallMenu) => void; children?: ReactNode }) {
  return <>
    <Key onClick={() => open('Audio mixer')}>Audio mixer</Key>
    <Key onClick={() => open('Cameras')}>Cameras</Key>
    {children}
  </>
}

export function useMix(speakers: string[]) {
  const [levels, set] = useState<Record<string, number>>({})
  const [muted, mute] = useState<Record<string, boolean>>({})
  const [duck, toggle] = useSoundPreference('ducking')
  const gain = (id: string) => muted[id] ? 0 : (levels[id] ?? 100) / 100
  const voice = (id: string) => gain('Friends') * gain(id)
  const talking = speakers.some(id => voice(id) > 0)
  const cinema = gain('Cinema') * (duck && talking ? 0.3 : 1)
  return { levels, muted, duck, cinema, toggle, voice, talking,
    adjust: (id: string, level: number) => {
      set(prev => ({ ...prev, [id]: level }))
      mute(prev => ({ ...prev, [id]: false }))
    },
    flip: (id: string) => mute(prev => ({ ...prev, [id]: !prev[id] })),
  }
}

export function Mixer({ mix, people }: { mix: ReturnType<typeof useMix>; people: { id: string; name: string }[] }) {
  function row(id: string, name: string) {
    const off = mix.muted[id]
    const Icon = off ? VolumeCrossIcon : VolumeLoudIcon
    return <div key={id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_52%_auto] items-center gap-(--space-4)">
      <span className="truncate" title={name}>{name}</span>
      <div className="flex min-w-0">
        <AnalogSlider label={name + ' volume'} value={mix.levels[id] ?? 100} onChange={v => mix.adjust(id, v)} />
      </div>
      <Key size="icon" aria-label={(off ? 'Unmute ' : 'Mute ') + name + ' for me'}
        primary={off || undefined} aria-pressed={off ?? false} onClick={() => mix.flip(id)}><Icon size={16} /></Key>
    </div>
  }
  return <>
    <SheetSection title="Cinema" detail={'Playing at ' + Math.round(mix.cinema * 100) + '%'}>
      {row('Cinema', 'Cinema')}
      <Key primary={mix.duck || undefined} aria-pressed={mix.duck} onClick={() => mix.toggle(!mix.duck)}>
        <span className="whitespace-normal">Lower film during speech · {mix.duck ? 'On' : 'Off'}</span>
      </Key>
    </SheetSection>
    <SheetSection title="Voices" detail="Only you hear these changes">
      {row('Friends', 'Friends')}
      {people.map(person => row(person.id, person.name))}
    </SheetSection>
  </>
}
