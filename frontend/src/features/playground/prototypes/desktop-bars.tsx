import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { DesktopPreview } from '../desktop-preview'
import { Taskbar } from '../../desktop/taskbar'
import { MenuBar } from '../desktop-bars/menu-bar'
import { TaskbarTop } from '../desktop-bars/taskbar'
import { Spotlight } from '../desktop-bars/spotlight'
import { PrototypePicker } from '../prototype-picker'

export const title = 'Desktop bars'

const directions = [
  { name: 'Menu Bar', Top: MenuBar, Bottom: null },
  { name: 'Taskbar', Top: TaskbarTop, Bottom: Taskbar },
  { name: 'Spotlight', Top: Spotlight, Bottom: null },
]
const names = directions.map(direction => direction.name)

export function Preview() {
  const { v = 1 } = useSearch({ from: '/playground' })
  const navigate = useNavigate({ from: '/playground' })
  const [replay, setReplay] = useState(0)
  const index = v >= 1 && v <= directions.length ? v - 1 : 0
  const { Top, Bottom } = directions[index]
  return <>
    <div className="min-h-0 min-w-0 [--desk-preview-height:100%] [&_.shiba-desktop]:h-full">
      <DesktopPreview key={names[index] + replay} Top={Top} Bottom={Bottom} />
    </div>
    <PrototypePicker names={names} index={index} onSelect={next => {
      void navigate({ search: previous => ({ ...previous, v: next + 1 }), replace: true, resetScroll: false })
      if (next === index) setReplay(count => count + 1)
    }} onReplay={() => setReplay(count => count + 1)} />
  </>
}
