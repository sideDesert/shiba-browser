import type { Meta, StoryObj } from '@storybook/react-vite'
import { loungeTheme, loungeControls } from './lounge/theme-controls'
import { Compare } from './calls/picker'
import { Session } from './calls/session'

export default {
  title: 'SHIBA II/Lounge/Calls',
  component: Session,
  decorators: [loungeTheme],
  args: { dark: true },
  argTypes: loungeControls,
} satisfies Meta<React.ComponentProps<typeof Session> & import('./lounge/theme-controls').LoungeColors>

type Story = StoryObj<typeof Session>
export const CompareLayouts: Story = { render: args => <Compare {...args} />, args: { initial: 'screening', group: true } }
export const DirectChat: Story = { args: { initial: 'chat' } }
export const VideoCall: Story = {}
export const StartScreening: Story = { args: { initial: 'screening' } }
export const ActiveSpeaker: Story = { args: { group: true, initial: 'screening' } }
export const GroupCall: Story = { args: { group: true, layout: 'Side by side' } }
export const Filmstrip: Story = { args: { group: true, initial: 'screening', layout: 'Filmstrip' } }
export const CameraControls: Story = { args: { group: true, menu: 'Cameras', initial: 'screening' } }
export const AudioMixer: Story = { args: { group: true, menu: 'Audio mixer', initial: 'screening' } }
export const InviteFriends: Story = { args: { menu: 'Invitations' } }
export const FullscreenScreening: Story = { args: { initial: 'screening', expanded: true } }
export const FullscreenCall: Story = { args: { initial: 'call', expanded: true } }
export const SideBySide: Story = { args: { initial: 'screening', layout: 'Side by side', group: true } }
export const PinnedFriend: Story = { args: { initial: 'screening', group: true, pinned: 'Theo' } }
export const CinemaOnly: Story = { args: { initial: 'screening', expanded: true, hidden: true } }
export const DevicesOff: Story = { args: { camera: false, microphone: false } }
export const GroupChat: Story = { args: { group: true, initial: 'chat' } }
