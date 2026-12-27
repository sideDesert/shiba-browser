import type { StoryObj } from '@storybook/react-vite'
import { expect, waitFor } from 'storybook/test'
import { Console } from '../../src/application/application'

export default {
  title: 'SHIBA II/Settings/Screen',
  render: () => <Console initiallyPowered initialApp="Settings" lounge={null} />,
}
export const Settings: StoryObj = {
  play: async ({ canvas, userEvent }) => {
    for (const name of ['Account', 'System', 'About', 'Appearance']) {
      const tab = await canvas.findByRole('tab', { name }, { timeout: 6000 })
      await waitFor(() => expect(tab).toBeVisible(), { timeout: 5000 })
      await userEvent.click(tab)
      await waitFor(() => expect(tab).toHaveAttribute('aria-selected', 'true'))
    }
  },
}
