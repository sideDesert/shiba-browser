import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fireEvent, within, waitFor } from 'storybook/test'
import { Dial, type Key } from '../../src/application/radio/dial'
import { Screen } from '../../src/application/radio/screen'
import { stations, wrap } from '../../src/application/radio/stations'
import type { Status } from '../../src/application/radio/use-radio-playback'

function Display({
  status,
  progress,
  notice,
  menu,
  spoken,
}: {
  status: Status
  progress: number
  notice: string
  menu: boolean
  spoken: boolean
}) {
  const [position, move] = useState(0)
  const [selected, select] = useState(0)
  const track = stations[wrap(Math.round(position))].songs[0]
  return (
    <Screen
      position={position}
      selected={selected}
      menuPosition={selected}
      menu={menu}
      volume={0}
      song={spoken ? { ...track, file: 'studio/preview' } : track}
      status={status}
      progress={progress}
      progressRef={null}
      notice={notice}
      onSelect={(i) => {
        select(i)
        move(i)
      }}
      onTurn={(delta) => move((p) => p + delta)}
      onRelease={() => move((p) => wrap(Math.round(p)))}
    />
  )
}

export default {
  title: 'SHIBA II/Radio/Receiver',
  component: Display,
  args: { status: 'playing', progress: 0.45, notice: '', menu: false, spoken: false },
  argTypes: {
    progress: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    status: { control: 'select', options: ['paused', 'loading', 'playing', 'error'] },
  },
  decorators: [
    (Story) => (
      <div className="min-h-dvh grid place-items-center bg-(--screen-bezel)">
        <div className="w-[min(88vw,400px)] [container-type:inline-size] text-(--hardware-ivory)">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof Display>
type Story = StoryObj<typeof Display>
const display = (status: Status, props: Partial<React.ComponentProps<typeof Display>> = {}): Story => ({
  args: { status, ...props },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('img', { name: args.status })).toBeVisible()
    if (args.notice) await expect(canvas.getByRole('status')).toHaveTextContent(args.notice)
    if (args.spoken) await expect(canvas.queryByText(stations[0].songs[0].title, { exact: false })).toBeNull()
  },
})
export const Loading = display('loading', { progress: 0 })
export const Paused = display('paused')
export const Playing = display('playing')
export const Error = display('error', { notice: 'Signal unavailable' })
export const SpokenBreak = display('playing', { spoken: true })
export const VolumeNotice = display('playing', { notice: 'Volume 60%' })
export const Directory: Story = {
  args: { menu: true },
  play: async ({ canvasElement, userEvent }) => {
    const rows = within(canvasElement).getAllByRole('button', { name: (text) => text.startsWith('0') })
    const last = rows[rows.length - 1]
    await userEvent.click(last)
    await expect(
      within(canvasElement)
        .getAllByRole('button', { name: (text) => text.startsWith('0') })
        .at(-1)
    ).toHaveAttribute('aria-current', 'true')
    await userEvent.click(within(canvasElement).getAllByRole('button', { name: (text) => text.startsWith('0') })[0])
    await expect(
      within(canvasElement).getAllByRole('button', { name: (text) => text.startsWith('0') })[0]
    ).toHaveAttribute('aria-current', 'true')
  },
}

function Wheel() {
  const [value, set] = useState('')
  const [position, turn] = useState(0)
  return (
    <div className="grid justify-items-center gap-4">
      <div className="w-2/3">
        <Dial
          stationCount={stations.length}
          position={position}
          silent={value === 'play'}
          volume={0}
          onKey={set}
          onTurn={(delta) => turn((p) => p + delta)}
          onRelease={() => set('released')}
          onVolume={(n) => set(String(n))}
        />
      </div>
      <output>{value}</output>
    </div>
  )
}
function keyStory(key: Key): Story {
  return {
    render: () => <Wheel />,
    play: async ({ canvasElement, canvas }) => {
      const target = canvasElement.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)!
      target.focus()
      await fireEvent.click(target, { detail: 0 })
      await expect(canvas.getByRole('status')).toHaveTextContent(key)
    },
  }
}
export const MenuKey = keyStory('menu')
export const PreviousKey = keyStory('prev')
export const NextKey = keyStory('next')
export const PlayKey = keyStory('play')
export const TuneKey = keyStory('center')

const pointer = { pointerId: 1, isPrimary: true, button: 0, pointerType: 'touch' }
export const HoldForVolume: Story = {
  render: () => <Wheel />,
  play: async ({ canvasElement, canvas }) => {
    const dial = canvasElement.querySelector<HTMLElement>('[data-dial]')!
    const key = dial.querySelector('[data-key=center]')!
    const { left, top, width, height } = dial.getBoundingClientRect()
    const x = left + width / 2,
      y = top + height / 2
    dial.setPointerCapture = () => {}
    try {
      await fireEvent.pointerDown(key, { ...pointer, clientX: x, clientY: y })
    } finally {
      Reflect.deleteProperty(dial, 'setPointerCapture')
    }
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('0'))
    await fireEvent.pointerMove(dial, { ...pointer, clientX: x + 40, clientY: y })
    await fireEvent.pointerMove(dial, { ...pointer, clientX: x, clientY: y + 40 })
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('39'))
    await fireEvent.pointerUp(dial, pointer)
    await expect(canvas.getByRole('status')).not.toHaveTextContent('center')
  },
}
export const Swipe: Story = {
  play: async ({ canvasElement }) => {
    const screen = canvasElement.querySelector<HTMLElement>('.touch-pan-y')!
    const { left, width } = screen.getBoundingClientRect()
    screen.setPointerCapture = () => {}
    try {
      await fireEvent.pointerDown(screen, { ...pointer, clientX: left + width * 0.9 })
    } finally {
      Reflect.deleteProperty(screen, 'setPointerCapture')
    }
    await fireEvent.pointerMove(screen, { ...pointer, clientX: left + width * 0.1 })
    await fireEvent.pointerUp(screen, pointer)
    await expect(screen.querySelector('[aria-hidden=false]')).toHaveTextContent(stations[1].name)
  },
}
