import { createQueryClient } from '../lib/query'
import { toast } from '../components/ui/toast'
import { useEffect, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RoutePending } from '../features/auth/route-pending'
import { createFileRoute, Outlet, useMatch } from '@tanstack/react-router'
import { requireDesktopSession } from '../features/auth/require-session'
import { LiveApplication } from '../features/lounge/live-application'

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
  useEffect(() => toast.clear, [])
  const [client] = useState(createQueryClient)
  const room = useMatch({ from: '/_desktop/rooms/$roomId', shouldThrow: false })
  return <QueryClientProvider client={client}>
    {(!room || room.status === 'pending' || room.loaderData) && <LiveApplication userId={userId} routeRoom={room && room.loaderData} />}
    <Outlet />
  </QueryClientProvider>
}
