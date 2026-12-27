import { useState, type ReactElement } from 'react'
import type { StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import * as P from '../../src/application/lounge/aqua/parts'
import * as I from '../../src/application/lounge/aqua/icons'
import { parts } from './fixture'

export default { title: 'SHIBA II/Lounge/Navigation', ...parts }
const rooms: P.ListProps['entries'] = [
  { id: '1', name: 'Film Club', icon: 'film', status: 'screening' },
  { id: '2', name: 'Late Show', icon: 'projector', status: 'call' },
  { id: '3', name: 'Sunday Cinema and International Documentary Society', icon: 'star' },
]
const people: P.ListProps['entries'] = [
  { id: '1', name: 'You', icon: 'star', self: true },
  { id: '2', name: 'Maya', icon: 'maya', friend: true },
  { id: '3', name: 'Theo', icon: 'theo' },
]

type Click = (value: string) => void
function action(render: (pick: Click) => ReactElement, name: string, result: string): StoryObj {
  const pick = fn<Click>()
  return {
    render: () => render(pick),
    beforeEach: () => {
      pick.mockClear()
    },
    play: async ({ canvas, userEvent }) => {
      await userEvent.click(canvas.getByRole('button', { name: (text) => text.includes(name) }))
      await expect(pick).toHaveBeenCalledExactlyOnceWith(result)
    },
  }
}
export const Action = action((pick) => <P.Action onClick={() => pick('open')}>Open room</P.Action>, 'Open room', 'open')
export const RailButton = action(
  (pick) => (
    <P.RailButton label="Room chat" pressed onClick={() => pick('chat')}>
      Chat
    </P.RailButton>
  ),
  'Room chat',
  'chat'
)
export const BrowserStop = action((pick) => <P.BrowserStop stop={() => pick('stop')} />, 'Stop Browser', 'stop')
export const Row = action((pick) => <P.Row {...rooms[0]} active click={() => pick('1')} />, 'Film Club', '1')
export const Rows = action((pick) => <P.Rows entries={rooms} selected="1" choose={pick} />, 'Late Show', '2')
export const Requests = action((pick) => <P.Requests items={people.slice(1)} open={(r) => pick(r.id)} />, 'Maya', '2')
export const EmptyRequests = () => <P.Requests items={[]} open={fn()} />
export const Members = action(
  (pick) => (
    <P.Members
      members={people}
      invite
      show={(page) => pick(typeof page === 'string' ? page : page.id)}
      message={pick}
    />
  ),
  'My icon',
  'My icon'
)
export const Friend = action(
  (pick) => <P.Members members={people.slice(1)} invite={false} show={fn()} message={pick} />,
  'Message',
  'direct:2'
)
function fold(render: () => ReactElement): StoryObj {
  return {
    render,
    play: async ({ canvas, userEvent }) => {
      const toggle = canvas.getByRole('button', { name: (text) => text.includes('Rooms') })
      await userEvent.click(toggle)
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await userEvent.click(toggle)
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    },
  }
}
export const Folder = fold(() => <P.Folder title="Rooms" entries={rooms} selected="1" choose={fn()} />)
export const Panel = fold(() => (
  <P.Panel title="Rooms">
    <P.Rows entries={rooms} choose={fn()} />
  </P.Panel>
))
export const Screening = {
  args: { status: 'screening', viewers: 4 },
  argTypes: { status: { control: 'select', options: ['screening', 'call', 'idle', 'unavailable'] } },
  render: (args: React.ComponentProps<typeof P.Screening>) => <P.Screening {...args} />,
}
export const Idle = () => <P.Screening />
export const Unavailable = () => <P.Screening status="unavailable" />
export const Icon = {
  args: { name: 'maya' },
  argTypes: { name: { control: 'select', options: [...I.names, 'rooms'] } },
  render: ({ name }: { name: I.IconName }) => <I.Icon name={name} />,
}
export const Computer = () => <I.Computer />
export const ConversationIcon = {
  args: { rooms: true, toolbar: false },
  render: (args: React.ComponentProps<typeof I.ConversationIcon>) => <I.ConversationIcon {...args} />,
}
export const LoungeBadge = () => (
  <div className="w-32 h-16">
    <P.LoungeBadge />
  </div>
)

function Tools(props: Partial<React.ComponentProps<typeof P.Toolbar>>) {
  const [current, open] = useState('')
  return (
    <div className="h-20 grid">
      <P.Toolbar count={3} open={open} current={current} screen={() => open('Rooms')} {...props} />
    </div>
  )
}
export const Toolbar: StoryObj<React.ComponentProps<typeof Tools>> = {
  args: { busy: false, status: 'idle', count: 3, inCall: false, showInvites: false },
  argTypes: { status: { options: ['idle', 'screening', 'unavailable', 'call'], control: 'select' } },
  render: (args) => <Tools {...args} />,
  play: async ({ canvas, userEvent }) => {
    for (const name of ['New Chat', 'Rooms', 'Friends', 'Invites']) {
      const button = canvas.getAllByRole('button', { name: (text) => text.startsWith(name) })[0]
      await userEvent.click(button)
      await expect(button).toHaveAttribute('aria-pressed', 'true')
    }
  },
}
export const Busy = () => <Tools busy />
export const InCall = () => <Tools inCall count={0} />
export const JoinScreening = () => <Tools status="screening" />
export const Direct = () => <Tools directLabel="Call or screen" />
