import { useNavigate, useSearch } from '@tanstack/react-router'
import { PrototypePicker } from '../prototype-picker'
import { Overview } from '../room-details/overview'
import { Roster } from '../room-details/roster'
import { RoomPanels, useRoomPreview } from '../room-details/shared'
import { Tabbed } from '../room-details/tabbed'
import '../room-details/room-details.css'

export const title = 'Room details'

const names = ['Overview', 'Roster', 'Tabs']
const layouts = [Overview, Roster, Tabbed]

function Stage({ index }: { index: number }) {
  const room = useRoomPreview()
  const Layout = layouts[index]
  return <div className="room-proto-stage" aria-label="Room preview">
    <Layout room={room} />
    <RoomPanels room={room} />
  </div>
}

export function Preview() {
  const { v = 1 } = useSearch({ from: '/playground' })
  const navigate = useNavigate({ from: '/playground' })
  const index = v >= 1 && v <= layouts.length ? v - 1 : 0
  return <>
    <Stage key={index} index={index} />
    <PrototypePicker names={names} index={index} onSelect={next => {
      if (index === next) return
      void navigate({ search: previous => ({ ...previous, v: next + 1 }), replace: true, resetScroll: false })
    }} />
  </>
}
