import { useState, type ReactNode } from 'react'
import type { StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor } from 'storybook/test'
import { ActionBar as Bar, Readout as Status } from '../../src/features/desktop/action-bar'
import { ActionBarFrame as Frame } from '../../src/features/desktop/action-bar-frame'
import { ActionToast as Toast } from '../../src/features/desktop/action-toast'
import { ExtendedGlyphScreen as Tray } from '../../src/features/desktop/extended-glyph-screen'
import {
  SignalMap as MapPanel,
  SignalReceiver as Receiver,
  Matrix as Trace,
  stations,
} from '../../src/features/desktop/signal-receiver'
import { NotificationButton as Bell, WifiButton as Wifi } from '../../src/features/desktop/signal-buttons'
import { NotificationDrawer as Notices } from '../../src/features/desktop/notification-drawer'
import { ClockTime as Time } from '../../src/features/desktop/clock-time'
import { Weather as Forecast, type WeatherCondition } from '../../src/features/desktop/weather'
import { GlyphScreen } from '../../src/components/ui/glyph-screen'
import { HardwareVolume } from '../../src/shared/audio/use-sound'
import type { DisplayNotice } from '../../src/features/desktop/use-notifications'

export default {
  title: 'SHIBA II/Desktop/Display',
  decorators: [
    (Story: React.ComponentType) => (
      <HardwareVolume.Provider value={0}>
        <main className="min-h-dvh bg-(--screen-bezel)">
          <Story />
        </main>
      </HardwareVolume.Provider>
    ),
  ],
}
const notice: DisplayNotice = {
  id: 'preview',
  target: 'film',
  kind: 'group',
  author: 'Maya',
  name: 'Film Club',
  sender: 'Maya',
  invite: false,
  time: '18:30',
  createdAt: '2026-01-01T18:30:00Z',
  preview: 'Ready?',
  body: 'Ready?',
  subject: 'Film Club',
  symbol: [4, 14, 31, 14, 4],
  actions: [{ id: 'open', label: 'OPEN CHAT', run: fn() }],
}
function Controls() {
  const [powered, power] = useState(true)
  const [volume, set] = useState(0)
  return (
    <Bar
      title="Lounge"
      volume={volume}
      onVolumeChange={set}
      powered={powered}
      onPowerChange={power}
      value={() => ''}
      notices={[notice]}
      notificationCount={1}
    />
  )
}
export const ActionBar: StoryObj = {
  render: () => <Controls />,
  play: async ({ canvas, userEvent }) => {
    const wifi = canvas.getByRole('button', { name: 'Wi-Fi' })
    const bell = canvas.getByRole('button', { name: 'Notifications' })
    await userEvent.click(bell)
    await expect(bell).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(wifi)
    await expect(bell).toHaveAttribute('aria-expanded', 'false')
    await expect(wifi).toHaveAttribute('aria-expanded', 'true')
    await userEvent.keyboard('{Escape}')
    await expect(wifi).toHaveAttribute('aria-expanded', 'false')
  },
}
function toggle(label: string, render: () => React.ReactElement): StoryObj {
  return {
    render,
    play: async ({ canvas, userEvent }) => {
      const button = canvas.getByRole('button', { name: label })
      await userEvent.click(button)
      await expect(button).toHaveAttribute('aria-pressed', 'true')
    },
  }
}
export const NotificationButton = toggle('Notifications', () => <Bell />)
export const WifiButton = toggle('Wi-Fi', () => <Wifi />)
export const ActionBarFrame = toggle('Wi-Fi', () => (
  <Frame
    on
    display={
      <GlyphScreen>
        <Status title="Lounge" format={24} />
      </GlyphScreen>
    }
  >
    <Bell />
    <Wifi />
  </Frame>
))
function Drawer() {
  const [open, set] = useState(true)
  return (
    <Tray label="Receiver" id="station-panel" open={open} onOpenChange={set}>
      <ReceiverPanel />
    </Tray>
  )
}
export const ExtendedGlyphScreen: StoryObj = {
  render: () => <Drawer />,
  play: async ({ canvas, userEvent }) => {
    const latch = canvas.getByLabelText('Screen latch')
    latch.focus()
    await userEvent.keyboard('{Enter}')
    await expect(latch).toHaveAttribute('aria-expanded', 'false')
    await userEvent.keyboard('{Enter}')
    await expect(latch).toHaveAttribute('aria-expanded', 'true')
  },
}
function ReceiverPanel({ map = false, selected = 0, unlocked = false }) {
  const [index, tune] = useState(selected)
  return map ? (
    <MapPanel selected={index} onTune={tune} />
  ) : (
    <Receiver active selected={index} onTune={tune} unlocked={unlocked} />
  )
}
const screen = (content: ReactNode) => <GlyphScreen>{content}</GlyphScreen>
const receiver = (content: ReactNode) => (
  <Tray label="Signal receiver" id="receiver" open onOpenChange={fn()}>
    {content}
  </Tray>
)
function station(map: boolean): StoryObj {
  return {
    render: () => receiver(<ReceiverPanel map={map} />),
    play: async ({ canvas, userEvent }) => {
      const key = canvas.getByLabelText((map ? 'Locate ' : '') + 'Port Clementine')
      await userEvent.click(key)
      await expect(key).toHaveAttribute('aria-pressed', 'true')
    },
  }
}
export const SignalMap = station(true)
export const SignalReceiver = station(false)
export const WeakSignal = () => receiver(<ReceiverPanel selected={4} />)
export const Unlocked = () => receiver(<ReceiverPanel selected={4} unlocked />)
export const Matrix = () =>
  screen(
    <div className="h-48 grid">
      <Trace wave={stations[1].wave} />
    </div>
  )
export const ClockTime = {
  args: { format: 24 },
  argTypes: { format: { control: 'radio', options: [12, 24] } },
  render: ({ format }: { format: 12 | 24 }) => screen(<Time format={format} />),
}
export const Weather = {
  args: { condition: 'Sunny' },
  argTypes: {
    condition: {
      control: 'select',
      options: [
        'Sunny',
        'Clear night',
        'Partly cloudy',
        'Cloudy',
        'Rain',
        'Thunderstorm',
        'Snow',
        'Fog',
        'Wind',
        'Second sunset',
      ],
    },
  },
  render: ({ condition }: { condition: WeatherCondition }) => screen(<Forecast condition={condition} />),
}
export const Readout = () => screen(<Status title="Film Club" text="4 members" format={12} condition="Rain" />)
export const NotificationDrawer: StoryObj = {
  render: () => screen(<Notices items={[notice]} />),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: (text) => text.toUpperCase().includes('MARK READ') }))
    await expect(
      canvas.getByRole('button', { name: (text) => text.toUpperCase().includes('MARK UNREAD') })
    ).toBeEnabled()
    await userEvent.click(canvas.getByRole('button', { name: (text) => text.toUpperCase().includes('DISMISS') }))
    await userEvent.click(await canvas.findByRole('button', { name: (text) => text.toUpperCase().includes('UNDO') }))
    await expect(
      await canvas.findByRole('button', { name: (text) => text.toUpperCase().includes('DISMISS') })
    ).toBeEnabled()
  },
}
export const Loading = () => screen(<Notices items={[]} loading />)
export const AllClear = () => screen(<Notices items={[]} />)
const retry = fn()
export const Failed: StoryObj = {
  render: () => screen(<Notices items={[]} retry={retry} />),
  play: async ({ canvas, userEvent }) => {
    retry.mockClear()
    await userEvent.click(canvas.getByRole('button', { name: (text) => text.toUpperCase().includes('RETRY') }))
    await expect(retry).toHaveBeenCalledOnce()
  },
}
const dismiss = fn()
export const ActionToast: StoryObj = {
  render: () =>
    screen(
      <Toast
        fullscreen={null}
        waiting={2}
        item={{ key: 1, title: 'Invitation sent', duration: 60000, type: 'success' }}
        onDismiss={dismiss}
      />
    ),
  play: async ({ canvas, userEvent }) => {
    dismiss.mockClear()
    await userEvent.click(canvas.getByRole('button', { name: (text) => text.toUpperCase().includes('DISMISS') }))
    await waitFor(() => expect(dismiss).toHaveBeenCalledOnce())
  },
}
