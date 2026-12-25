import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { TicketAction } from '../src/components/ui/ticket-button'
import { toast } from '../src/components/ui/toast'
import { ActionBar } from '../src/features/desktop/action-bar'

function ToastPreview() {
  const [title, setTitle] = useState('LOUNGE')
  function send() {
    toast.info('Direct message', { description: 'From Mira', action: { label: 'View', onAction: () => setTitle('CHAT / MIRA') } })
  }
  return <main className="min-h-dvh">
    <ActionBar title={title} powered onPowerChange={() => {}} volume={50} onVolumeChange={() => {}} value={() => ''} />
    <div className="flex justify-center gap-3 pt-12">
      <TicketAction onClick={send}>Show toast</TicketAction>
      <TicketAction onClick={() => {
        send()
        toast.success('Invitation sent', { description: 'Ren' })
        toast.error('Couldn’t update notifications. Try again.')
      }}>Send 3 toasts</TicketAction>
    </div>
  </main>
}

const meta = {
  title: 'SHIBA II/Action Bar/Toast',
  component: ToastPreview,
  beforeEach: () => toast.clear,
} satisfies Meta<typeof ToastPreview>
export default meta

export const Message: StoryObj<typeof meta> = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Show toast'))
    await expect(canvas.getByRole('button', { name: 'DISMISS' })).toBeVisible()
  },
}

export const Multiple: StoryObj<typeof meta> = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Send 3 toasts'))
    await expect(canvas.getByRole('region', { name: 'Toast' })).toHaveTextContent('+2 MORE')
  },
}
