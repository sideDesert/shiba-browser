import type { Meta } from '@storybook/react-vite'
import { useId, type ReactNode } from 'react'
import * as Motif from '../../src/application/radio/motifs'
import * as Print from '../../src/application/radio/print'
import * as Hardware from '../../src/application/radio/hardware'
import * as Wheel from '../../src/application/radio/dial'
import { DirectoryTitle } from '../../src/application/radio/directory-title'
import * as Display from '../../src/application/radio/screen'
import { stations } from '../../src/application/radio/stations'

export default {
  title: 'SHIBA II/Radio/Parts',
  decorators: [
    (Story) => (
      <div className="grid min-h-dvh place-items-center bg-(--screen-bezel)">
        <div className="relative w-[min(72vw,340px)] [container-type:inline-size] text-(--hardware-ivory)">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta

function ink(shape: ReactNode, viewBox = '-75 -75 150 150') {
  return (
    <svg viewBox={viewBox} stroke="currentColor" fill="none">
      {shape}
    </svg>
  )
}
export const Crest = () => ink(<Motif.Crest />)
export const Hibiscus = () => ink(<Motif.Hibiscus />)
export const Marigold = () => ink(<Motif.Marigold />)
export const Paisley = () => ink(<Motif.Paisley />)
export const Plume = () => ink(<Motif.Plume />)
export const Flash = () => ink(<Print.Flash />)
export const Tag = () => ink(<Print.Tag />)
export const Dots = () => ink(<Print.Dots />)
export const GroovePrint = () => ink(<Print.GroovePrint offset={0} />, '0 0 444 800')
export const WheelFace = () => (
  <div className="relative aspect-square">
    <Wheel.WheelFace />
  </div>
)
export const Ring = () => (
  <div className="aspect-square">
    <Wheel.Ring />
  </div>
)
export const SurfaceGrain = () => (
  <div className="aspect-square bg-(--hardware-brass-stripe)">
    <Hardware.SurfaceGrain />
  </div>
)
export function PaperFibers() {
  const id = useId()
  return (
    <svg viewBox="0 0 100 100">
      <defs>
        <Hardware.PaperFibers id={id} />
      </defs>
      <rect width="100" height="100" fill="currentColor" filter={`url(#${id})`} />
    </svg>
  )
}
export const Title = () => (
  <div className="bg-(--hardware-ivory)">
    <DirectoryTitle active volume={0} />
  </div>
)
export const StationWindow = {
  args: { index: 0 },
  argTypes: { index: { control: 'select', options: stations.map((_, i) => i) } },
  render: ({ index }: { index: number }) => (
    <div className="aspect-square">
      <Display.StationWindow index={index} />
    </div>
  ),
}
export const SongTitle = {
  args: { title: 'An unusually long title for testing horizontal overflow', artist: 'Studio 7' },
  render: (args: { title: string; artist: string }) => (
    <div className="flex">
      <Display.SongTitle {...args} />
    </div>
  ),
}
export const Stopped = () => <Hardware.Reels playing={false} />
export const Fast = () => <Hardware.Reels fast />
