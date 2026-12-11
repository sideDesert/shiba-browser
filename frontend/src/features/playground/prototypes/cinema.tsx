import { useNavigate, useSearch } from '@tanstack/react-router'
import { SegmentedControl, SegmentedControlItem } from '../../../components/ui/segmented-control'
import { Cinema } from '../cinema/cinema'
import { largeCinemaLibrary, sampleRooms, worstCaseRooms } from '../cinema/cinema-data'

export const title = 'Cinema'

const datasets = { demo: sampleRooms, worst: worstCaseRooms, empty: [], one: [worstCaseRooms[2]], large: largeCinemaLibrary }

export function Preview() {
  const { data = 'demo' } = useSearch({ from: '/playground' })
  const navigate = useNavigate({ from: '/playground' })
  return <>
    <div className="cinema-harness-controls">
      <SegmentedControl variant="compact" aria-label="Cinema test data" value={data} onValueChange={next => {
        if (next !== 'demo' && next !== 'worst' && next !== 'empty' && next !== 'one' && next !== 'large') return
        void navigate({ search: previous => ({ ...previous, data: next === 'demo' ? undefined : next }), replace: true, resetScroll: false })
      }}>
        <SegmentedControlItem value="demo">Demo data</SegmentedControlItem>
        <SegmentedControlItem value="worst">Worst case</SegmentedControlItem>
        <SegmentedControlItem value="empty">Empty</SegmentedControlItem>
        <SegmentedControlItem value="one">One</SegmentedControlItem>
        <SegmentedControlItem value="large" aria-label="1,001 rooms">1,001</SegmentedControlItem>
      </SegmentedControl>
    </div>
    <Cinema key={data} initialRooms={datasets[data]} />
  </>
}
