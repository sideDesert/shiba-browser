import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { PrototypePicker } from '../prototype-picker'
import { RoomLayout } from '../room-layouts/room-layout'

export const title = 'Room layouts'

const names = ['Rail', 'Speaker', 'Gallery']
const layouts = [
  { direction: 'rail', defaultRosterWidth: 248 },
  { direction: 'speaker', defaultRosterWidth: 318 },
  { direction: 'gallery', defaultRosterWidth: 370 },
] as const

export function Preview() {
  const { v = 1 } = useSearch({ from: '/playground' })
  const navigate = useNavigate({ from: '/playground' })
  const [replay, setReplay] = useState(0)
  const index = v >= 1 && v <= layouts.length ? v - 1 : 0

  return <>
    <RoomLayout key={names[index] + replay} {...layouts[index]} />
    <PrototypePicker names={names} index={index} onSelect={next => {
      void navigate({ search: previous => ({ ...previous, v: next + 1 }), replace: true, resetScroll: false })
    }} onReplay={() => setReplay(count => count + 1)} />
  </>
}
