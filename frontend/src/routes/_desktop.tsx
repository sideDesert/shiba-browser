import { createQueryClient } from '../lib/query'
import { useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RoutePending } from '../features/auth/route-pending'
import { createFileRoute, useMatch } from '@tanstack/react-router'
import { requireDesktopSession } from '../features/auth/require-session'
import { Desktop } from '../features/desktop/desktop'
import { AppToasts } from '../components/ui/toast'

export const Route = createFileRoute('/_desktop')({
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  beforeLoad: async ({ location, context }) => {
    const chat = new URLSearchParams(location.searchStr).get('chat') === 'true'
    const destination = location.pathname + (chat ? '?chat=true' : '')
    return { session: await requireDesktopSession(context.queryClient, destination) }
  },
  pendingMs: 180,
  pendingMinMs: 0,
  pendingComponent: () => <RoutePending label="Opening Shiba…" />,
  component: DesktopRoute,
})

function DesktopRoute() {
  const { session } = Route.useRouteContext()
  return <DesktopSession key={session.userId} userId={session.userId} />
}

function DesktopSession({ userId }: { userId?: string }) {
  const [client] = useState(createQueryClient)
  const room = useMatch({ from: '/_desktop/rooms/$roomId', shouldThrow: false })
  return <QueryClientProvider client={client}>
    <Desktop userId={userId} roomId={room && room.params.roomId} room={room && room.loaderData} />
    <AppToasts top={Boolean(room)} />
  </QueryClientProvider>
}
