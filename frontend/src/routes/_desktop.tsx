import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RoutePending } from '../features/auth/route-pending'
import { createFileRoute, useMatch } from '@tanstack/react-router'
import { requireDesktopSession } from '../features/auth/require-session'
import { Desktop } from '../features/desktop/desktop'
import { AppToasts } from '../components/ui/toast'

export const Route = createFileRoute('/_desktop')({
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  beforeLoad: async ({ location }) => {
    const chat = new URLSearchParams(location.searchStr).get('chat') === 'true'
    const destination = location.pathname + (chat ? '?chat=true' : '')
    return { session: await requireDesktopSession(destination) }
  },
  pendingMs: 180,
  pendingMinMs: 0,
  pendingComponent: () => <RoutePending label="Opening Shiba…" />,
  component: DesktopRoute,
})

function DesktopRoute() {
  const [client] = useState(() => new QueryClient())
  const { session } = Route.useRouteContext()
  const room = useMatch({ from: '/_desktop/rooms/$roomId', shouldThrow: false })
  return <QueryClientProvider client={client}>
    <Desktop key={session.userId} userId={session.userId} roomId={room && room.params.roomId} room={room && room.loaderData} />
    <AppToasts />
  </QueryClientProvider>
}
