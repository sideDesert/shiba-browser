import { useState } from 'react'
import type { Meta } from '@storybook/react-vite'
import { Console } from '../src/application/service/service'
import { networks } from '../src/application/radio/schedule'
import { Radio, useReceiver } from '../src/application/radio/radio'
import { Dial } from '../src/application/radio/dial'
import { StationPrint } from '../src/application/radio/print'
import { Case, TapeLabel, Speaker, Reels } from '../src/application/radio/hardware'
import { Artwork, Screen, Directory } from '../src/application/radio/screen'
import { stations, wrap } from '../src/application/radio/stations'
import { Screw } from '../src/features/desktop/screw'

export default {
  title: 'SHIBA II/Radio',
  id: 'shiba-ii-radio',
  args: { station: 0, region: 0 },
  argTypes: {
    region: { options: networks.map((_, i) => i), control: { type: 'select', labels: networks } },
    station: {
      options: stations.map((_, i) => i),
      control: { type: 'select', labels: stations.map((s) => s.name) },
    },
  },
  decorators: [
    (Story, context) => context.name === 'Desktop' ? <Story /> : (
      <div className="grid place-items-center min-h-dvh py-4 bg-radial from-(--hardware-brass-recess) to-(--screen-bezel)">
        <div className="w-[clamp(286px,min(92vw,49svh),444px)] [container-type:inline-size]">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<Props>

type Props = { station: number; region: number }
export const Desktop = () => <Console initiallyPowered initialApp="Radio" lounge={null} />
export const Player = ({ station, region }: Props) => <Radio key={station + '-' + region} initial={station} region={region} />
export const TheGroove = () => <Radio initial={4} />
export const OrangeCase = () => <Case />
export const PrintedArtwork = {
  args: { position: 0 },
  argTypes: {
    position: {
      control: { type: 'range', min: 0, max: stations.length, step: 0.01 },
    },
    station: { table: { disable: true } },
  },
  render: ({ position }: { position: number }) => (
    <Case>
      <StationPrint position={position} />
    </Case>
  ),
}
export const ClickWheel = () => {
  const receiver = useReceiver()
  return (
    <div className="grid justify-items-center gap-5 text-(--hardware-ivory)">
      <div className="w-[64%]">
        <Dial {...receiver.dial} />
      </div>
      <output>
        {receiver.screen.notice ||
          stations[receiver.band[receiver.screen.menu ? receiver.screen.selected : wrap(Math.round(receiver.position), receiver.band.length)]].name}
      </output>
    </div>
  )
}
export const Display = ({ station }: Props) => <DisplayDemo key={station} station={station} />
function DisplayDemo({ station }: Pick<Props, "station">) {
  const receiver = useReceiver(station)
  return (
    <div className="w-[84.7%] mx-auto">
      <Screen {...receiver.screen} />
    </div>
  )
}
export const Cover = ({ station }: Props) => (
  <div className="aspect-square">
    <Artwork index={station} />
  </div>
)
export const StationMenu = ({ station }: Props) => <MenuDemo key={station} station={station} />
function MenuDemo({ station }: Pick<Props, "station">) {
  const [selected, select] = useState(station)
  return (
    <div className="w-[76%] mx-auto">
      <Directory selected={selected} onSelect={select} />
    </div>
  )
}
export const TapeReels = {
  args: { playing: true, fast: false },
  render: ({ playing, fast }: { playing: boolean; fast: boolean }) => (
    <div className="w-[49%] mx-auto">
      <Reels playing={playing} fast={fast} />
    </div>
  ),
}
export const Label = () => (
  <div className="w-[39%] mx-auto -rotate-12">
    <TapeLabel />
  </div>
)
export const SpeakerGrille = () => (
  <div className="w-[23%] mx-auto">
    <Speaker />
  </div>
)
export const Fastener = () => (
  <div className="grid place-items-center">
    <Screw rotation={-12} />
  </div>
)
