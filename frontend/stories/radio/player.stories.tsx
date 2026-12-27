import type { StoryObj } from '@storybook/react-vite'
import { expect, waitFor, fireEvent } from 'storybook/test'
import { Radio } from '../../src/application/radio/radio'
import { HardwareVolume } from '../../src/shared/audio/use-sound'
import { stations } from '../../src/application/radio/stations'
import { carriers } from '../../src/application/radio/schedule'

export default {
  title: 'SHIBA II/Radio/Screen',
  render: ({ region, initial }: { region: number; initial: number }) => (
    <HardwareVolume.Provider value={0}>
      <div className="grid place-items-center h-dvh [container-type:size] bg-(--screen-bezel)">
        <Radio key={region + '-' + initial} region={region} initial={initial} />
      </div>
    </HardwareVolume.Provider>
  ),
  args: { region: 0, initial: 0 },
}
type Story = StoryObj<{ region: number; initial: number }>
export const Receiver: Story = {
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    const menu = canvas.getByLabelText('Station menu')
    menu.focus()
    await userEvent.keyboard('{Enter}')
    const rows = () => canvas.getAllByRole('button', { name: (s) => s.startsWith('0') })
    await expect(rows()).toHaveLength(carriers(args.region).length)
    const index = rows().findIndex((row) => row.ariaCurrent === 'true')
    await userEvent.keyboard('{ArrowLeft}')
    await expect(rows()[(index + rows().length - 1) % rows().length]).toHaveAttribute('aria-current', 'true')
    await userEvent.keyboard('{ArrowRight}{Escape}')
    await expect(canvasElement.querySelector('[aria-current=true]')!.closest('[inert]')).not.toBeNull()
  },
}
export const RegionalBand: Story = {
  args: { region: 4, initial: 2 },
  play: async ({ canvas, userEvent }) => {
    const menu = canvas.getByLabelText('Station menu')
    menu.focus()
    await userEvent.keyboard('{Enter}')
    const rows = canvas.getAllByRole('button', { name: (s) => s.startsWith('0') })
    await expect(rows).toHaveLength(1)
    await expect(rows[0]).toHaveTextContent(stations[2].name)
  },
}
export const WheelTuning: Story = {
  play: async ({ canvasElement }) => {
    const dial = canvasElement.querySelector('[data-dial]')!
    const current = () => canvasElement.querySelector('[aria-hidden=false]')!.textContent
    const station = current()
    const ring = canvasElement.querySelector<HTMLElement>('[data-ring]')!
    const start = ring.style.transform
    await fireEvent.wheel(dial, { deltaY: 100 })
    await waitFor(() => expect(ring.style.transform).not.toBe(start))
    await waitFor(() => expect(current()).not.toBe(station))
  },
}
