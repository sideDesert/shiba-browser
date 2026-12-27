import { type ReactElement } from 'react'
import type { StoryObj } from '@storybook/react-vite'
import { expect, waitFor } from 'storybook/test'
import { HardwareVolume } from '../../src/shared/audio/use-sound'
import { DesktopDock as Dock, LoungeTV as Television, type DockApp } from '../../src/application/desktop-dock'
import { AppBase } from '../../src/components/ui/app-base'
import { useWindowStack } from '../../src/features/desktop/windows'
import * as Art from '../../src/application/dock-artwork'
import { DockBase as Base } from '../../src/features/desktop/dock-base'
import { Application } from '../application-preview'
import { Console as Desktop } from '../../src/application/service/service'
import { Screw as Fastener } from '../../src/features/desktop/screw'
import { BrandMark as Logo } from '../../src/components/ui/brand-mark'
import { BrandMark as Wordmark } from '../../src/features/desktop/brand-mark'
import { FactoryMark as Stamp } from '../../src/features/desktop/factory-mark'
import { Skylark as Bird } from '../../src/components/ui/hibari-logo'
import { Gradient as Paint } from '../../src/shared/gradient'

export default {
  title: 'SHIBA II/Desktop/Shell',
  decorators: [
    (Story: React.ComponentType) => (
      <HardwareVolume.Provider value={0}>
        <div
          data-lounge-theme="dark"
          className="min-h-dvh grid place-items-center bg-(--screen-bezel) text-(--hardware-ivory)"
        >
          <Story />
        </div>
      </HardwareVolume.Provider>
    ),
  ],
}
type Play = NonNullable<StoryObj['play']>
const launch: Play = async ({ canvas, userEvent }) => {
  const radio = await canvas.findByRole('button', { name: 'Radio' })
  await userEvent.click(radio)
  await expect(radio).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(radio)
  await expect(radio).toHaveAttribute('aria-pressed', 'false')
}
export const Console: StoryObj = {
  render: () => (
    <div className="h-dvh w-screen">
      <Desktop initiallyPowered lounge={null} />
    </div>
  ),
  play: launch,
}
export const LiveNotificationDrawer: StoryObj = {
  render: () => (
    <div className="h-dvh w-screen">
      <Application />
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    await canvas.findByLabelText('Message')
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications' }))
    await expect(canvas.getByRole('button', { name: 'Notifications' })).toHaveAttribute('aria-expanded', 'true')
  },
}
export const AppWindow: StoryObj = {
  render: () => (
    <div className="h-dvh w-screen">
      <Application />
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    const lounge = await canvas.findByRole('button', { name: 'Lounge' })
    await userEvent.click(lounge)
    await expect(lounge).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(lounge)
    await expect(lounge).toHaveAttribute('aria-pressed', 'true')
  },
}
function Launcher({ factory }: { factory: boolean }) {
  const stack = useWindowStack<DockApp>(['Lounge'])
  return (
    <div className="w-[min(95vw,312px)]">
      <Dock stack={stack} factory={factory} />
    </div>
  )
}
export const DesktopDock: StoryObj = { render: () => <Launcher factory />, play: launch }
export const LinearDock: StoryObj = { render: () => <Launcher factory={false} />, play: launch }
export const DockBase = () => (
  <div className="w-[min(92vw,312px)]">
    <Base />
  </div>
)
function icon(label: string, artwork: ReactElement): StoryObj {
  return {
    render: () => <AppBase label={label}>{artwork}</AppBase>,
    play: async ({ canvas, userEvent }) => {
      const app = canvas.getByLabelText(label)
      await userEvent.click(app)
      await expect(app).toHaveAttribute('aria-pressed', 'true')
    },
  }
}
export const LoungeTV = icon('Lounge', <Television />)
export const MeridianRadio = icon('Radio', <Art.MeridianRadio />)
export const HibariDial = icon('Settings', <Art.HibariDial />)
export const SidedesertCRT = icon('Sidedesert', <Art.SidedesertCRT />)
export const Screw: StoryObj = {
  render: () => <Fastener />,
  play: async ({ canvas, userEvent }) => {
    const screw = canvas.getByLabelText('Hold to turn screw')
    const head = screw.querySelector('path')!
    const angle = head.getAttribute('transform')
    screw.focus()
    await userEvent.keyboard('[Space>]')
    await waitFor(() => expect(head.getAttribute('transform')).not.toBe(angle))
    await userEvent.keyboard('[/Space]')
  },
}
export const BrandMark = () => <Logo size="large" />
export const DesktopBrandMark = () => <Wordmark />
export const FactoryMark = () => <Stamp />
export const Skylark = () => (
  <div className="w-40 fill-current">
    <Bird />
  </div>
)
export const Gradient = {
  args: { radial: false, vertical: false },
  render: (args: { radial: boolean; vertical: boolean }) => (
    <svg className="w-56" viewBox="0 0 100 100">
      <Paint
        {...args}
        id="preview-paint"
        stops={[
          [0, 'var(--hardware-ivory)'],
          [1, 'var(--hardware-brass-stripe)'],
        ]}
      />
      <rect width="100" height="100" fill="url(#preview-paint)" />
    </svg>
  ),
}
