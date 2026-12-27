import type { StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { Application } from '../application-preview'
import { theme } from './fixture'

export default { title: 'SHIBA II/Lounge/Screen', ...theme, render: () => <Application /> }
type Play = NonNullable<StoryObj['play']>
async function sheet({ canvas, userEvent }: Parameters<Play>[0], name: string) {
  await canvas.findByLabelText('Message', {}, { timeout: 5000 })
  await userEvent.click(
    await canvas.findByRole('button', { name: (text) => text === name || text.startsWith(name + ' (') })
  )
  const dialog = await canvas.findByRole('dialog')
  await waitFor(() => expect(dialog).toBeVisible())
  return within(dialog)
}
export const Lounge: StoryObj = {
  play: async (ctx) => {
    const { canvas, userEvent } = ctx
    const input = await canvas.findByLabelText('Message', {}, { timeout: 5000 })
    await userEvent.type(input, 'Meet at seven')
    const rooms = await sheet(ctx, 'Rooms')
    await userEvent.click(await rooms.findByText('Sunday Cinema'))
    await waitFor(() => expect(canvas.getByLabelText('Message')).toHaveValue(''))
    const back = await sheet(ctx, 'Rooms')
    await userEvent.click(await back.findByText('Film Club'))
    await waitFor(() => expect(canvas.getByLabelText('Message')).toHaveValue('Meet at seven'))
    await userEvent.clear(canvas.getByLabelText('Message'))
  },
}
export const NewChat: StoryObj = {
  play: async (ctx) => {
    const list = await sheet(ctx, 'New Chat')
    await expect(list.getByLabelText('Search friends and rooms')).toBeVisible()
  },
}
export const Rooms: StoryObj = {
  play: async (ctx) => {
    const list = await sheet(ctx, 'Rooms')
    await expect(list.getByText('Join room')).toBeVisible()
  },
}
export const Friends: StoryObj = {
  play: async (ctx) => {
    const list = await sheet(ctx, 'Friends')
    await expect(list.getByLabelText('Find a friend')).toBeVisible()
  },
}
export const Invites: StoryObj = {
  play: async (ctx) => {
    const list = await sheet(ctx, 'Invites')
    await expect(await list.findByText('Friend requests')).toBeVisible()
  },
}
export const Members: StoryObj = {
  play: async (ctx) => {
    const list = await sheet(ctx, '4 members')
    await expect(await list.findByText('Maya')).toBeVisible()
  },
}
export const Screening: StoryObj = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Start Screening' }, { timeout: 5000 }))
    await expect(await canvas.findByLabelText('Stop Browser')).toBeEnabled()
  },
}
export const BrowseWhileWatching: StoryObj = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Start Screening' }, { timeout: 5000 }))
    await userEvent.click(await canvas.findByRole('button', { name: 'Open Lounge' }))
    await userEvent.click(await canvas.findByRole('button', { name: 'Return to screening' }))
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Open Lounge' })).toBeVisible(), { timeout: 4000 })
  },
}
export const FriendRequest: StoryObj = {
  play: async (ctx) => {
    const list = await sheet(ctx, 'Invites')
    await ctx.userEvent.click(await list.findByText('Yuki'))
    await waitFor(() => expect(ctx.canvas.getByText('Decline')).toBeVisible())
    await waitFor(() => expect(ctx.canvas.getByText('Accept')).toBeVisible())
  },
}
export const CallOrScreen: StoryObj = {
  play: async (ctx) => {
    const list = await sheet(ctx, 'New Chat')
    await ctx.userEvent.click(await list.findByText('Maya'))
    await ctx.userEvent.click(await ctx.canvas.findByRole('button', { name: 'Call / Screen' }))
    await waitFor(() => expect(ctx.canvas.getByText('Microphone and camera start off.')).toBeVisible())
  },
}
export const Overview: StoryObj = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText('Message', {}, { timeout: 5000 })).toBeEnabled()
  },
}
function direct(scenario: 'incoming' | 'outgoing' | 'failed', action: 'Accept' | 'Cancel' | 'Decline'): StoryObj {
  return {
    render: () => <Application scenario={scenario} />,
    play: async (ctx) => {
      const list = await sheet(ctx, 'Invites')
      await ctx.userEvent.click(await list.findByText('Maya · Call'))
      const { canvas, userEvent } = ctx
      const control = await canvas.findByRole('button', { name: action })
      await userEvent.click(control)
      if (scenario === 'failed') {
        await waitFor(() => expect(control).toBeEnabled())
        await waitFor(() => expect(canvas.getByText('Incoming call')).toBeVisible())
      } else if (action === 'Accept') {
        await waitFor(() => expect(canvas.getAllByText('Connecting…').length).toBeGreaterThan(0))
      } else {
        await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
        const updated = await sheet(ctx, 'Invites')
        await expect(updated.queryByText('Maya · Call')).toBeNull()
      }
    },
  }
}
export const AcceptCall = direct('incoming', 'Accept')
export const DeclineCall = direct('incoming', 'Decline')
export const CancelCall = direct('outgoing', 'Cancel')
export const ExpiredCall = direct('failed', 'Accept')
export const NoRooms: StoryObj = {
  render: () => <Application scenario="empty" />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Create or join a room', {}, { timeout: 5000 }))
    await waitFor(() => expect(canvas.getByText('No rooms yet')).toBeVisible())
  },
}
export const RetryRooms: StoryObj = {
  render: () => <Application scenario="retry" />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Retry', {}, { timeout: 5000 }))
    await expect(await canvas.findByLabelText('Message')).toBeEnabled()
  },
}
