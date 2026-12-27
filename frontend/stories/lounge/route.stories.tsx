import { useState } from 'react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useParams,
} from '@tanstack/react-router'
import type { StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { LiveApplication as Live } from '../../src/features/lounge/live-application'
import { selfId } from '../application-data'
import { Preview, theme } from './fixture'

function Desktop({ roomId }: { roomId: string }) {
  const [router] = useState(() => {
    const root = createRootRoute()
    const desktop = createRoute({
      getParentRoute: () => root,
      id: '_desktop',
      beforeLoad: () => ({ session: { userId: selfId, canUploadPictures: true } }),
      component: function Shell() {
        const params = useParams({ strict: false })
        return (
          <Live
            userId={selfId}
            routeRoom={
              params.roomId ? { id: params.roomId, name: 'Film Club', role: 'admin', memberCount: 4 } : undefined
            }
          />
        )
      },
    })
    const home = createRoute({ getParentRoute: () => desktop, path: '/' })
    const room = createRoute({ getParentRoute: () => desktop, path: 'rooms/$roomId' })
    return createRouter({
      routeTree: root.addChildren([desktop.addChildren([home, room])]),
      history: createMemoryHistory({ initialEntries: ['/rooms/' + roomId] }),
    })
  })
  return (
    <div
      className="h-dvh"
      onSubmitCapture={(event) => {
        if (event.target instanceof HTMLFormElement && event.target.hasAttribute('action')) event.preventDefault()
      }}
    >
      <RouterProvider router={router} />
    </div>
  )
}
export default {
  title: 'SHIBA II/Lounge/Room link',
  ...theme,
  render: () => <Preview>{(ids) => <Desktop roomId={ids.get('Film Club')!} />}</Preview>,
}
export const LiveApplication: StoryObj = {
  play: async ({ canvas, userEvent }) => {
    await canvas.findByLabelText('Message', {}, { timeout: 5000 })
    await userEvent.click(canvas.getByRole('button', { name: 'Notifications' }))
    await expect(canvas.getByRole('button', { name: 'Notifications' })).toHaveAttribute('aria-expanded', 'true')
  },
}
