import { loungeControls, loungeTheme, type LoungeColors } from './lounge/theme-controls'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Application as Shiba } from './application-preview'

export default {
  title: 'SHIBA II/Application',
  id: 'shiba-ii-application',
  component: Shiba,
  args: { dark: true },
  argTypes: loungeControls,
  decorators: [loungeTheme],
} satisfies Meta<React.ComponentProps<typeof Shiba> & LoungeColors>

export const Application: StoryObj<typeof Shiba> = {}
