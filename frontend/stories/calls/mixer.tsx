import { useState } from 'react'
import { VolumeCrossIcon, VolumeLoudIcon } from '@solar-icons/react/linear'
import { AnalogSlider } from '../../src/components/ui/analog-slider'
import { Key } from '../../src/application/lounge/aqua/parts'
import { SheetSection } from '../../src/application/lounge/aqua/sheets'

export function useMix(speaker?: string) {
  const [levels, set] = useState<Record<string, number>>({ Cinema: 80 })
  const [muted, mute] = useState<Record<string, boolean>>({})
  const [duck, toggle] = useState(true)
  const gain = (name: string) => muted[name] ? 0 : levels[name] ?? 100
  const talking = speaker && gain(speaker) && gain('Friends')
  const cinema = duck && talking ? Math.round(gain('Cinema') * 0.3) : gain('Cinema')
  return { levels, muted, duck, cinema, toggle, gain,
    adjust: (name: string, level: number) => {
      set(prev => ({ ...prev, [name]: level }))
      mute(prev => ({ ...prev, [name]: false }))
    },
    flip: (name: string) => mute(prev => ({ ...prev, [name]: !prev[name] })),
  }
}

export function Mixer({ mix, names }: { mix: ReturnType<typeof useMix>; names: string[] }) {
  function row(name: string) {
    const off = mix.muted[name]
    const Icon = off ? VolumeCrossIcon : VolumeLoudIcon
    return <div key={name} className="flex items-center gap-(--space-4) flex-wrap">
      <span className="flex-1">{name}</span>
      <AnalogSlider label={name + ' volume'} value={mix.levels[name] ?? 100} onChange={v => mix.adjust(name, v)} />
      <Key size="compact" aria-label={(off ? 'Unmute ' : 'Mute ') + name + ' for me'}
        primary={off || undefined} aria-pressed={off ?? false} onClick={() => mix.flip(name)}><Icon size={16} /></Key>
    </div>
  }
  return <>
    <SheetSection title="Cinema" detail={'Playing at ' + mix.cinema + '%'}>
      {row('Cinema')}
      <Key primary={mix.duck || undefined} aria-pressed={mix.duck} onClick={() => mix.toggle(!mix.duck)}>
        Lower film during speech · {mix.duck ? 'On' : 'Off'}
      </Key>
    </SheetSection>
    <SheetSection title="Voices" detail="Only you hear these changes">
      {row('Friends')}
      {names.map(row)}
    </SheetSection>
  </>
}
