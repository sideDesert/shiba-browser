import { createQueryClient } from '../lib/query'
import { toast } from '../components/ui/toast'
import { useEffect, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RoutePending } from '../features/auth/route-pending'
import { createFileRoute, Outlet, useMatch } from '@tanstack/react-router'
import { requireDesktopSession } from '../features/auth/require-session'
import { Console } from '../application/application'
import { Gate } from '../manual/gate'
import { LiveApplication } from '../features/lounge/live-application'

export const Route = createFileRoute('/_desktop')({
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  beforeLoad: async ({ location, context }) => {
    const search = new URLSearchParams(location.searchStr)
    const chat = location.pathname.startsWith('/rooms/') && search.get('chat') === 'true'
    const destination = location.pathname + (chat ? '?chat=true' : '')
    const session = await requireDesktopSession(context.queryClient, destination)
    const app = location.pathname === '/' && search.get('app')
    const initialApp = location.pathname === '/welcome' ? 'Handbook' as const : app === 'radio' ? 'Radio' as const : undefined
    return { session, initialApp, lounge: app === 'lounge' }
  },
  pendingMs: 180,
  pendingMinMs: 0,
  pendingComponent: () => <RoutePending label="Opening Shiba…" />,
  component: DesktopRoute,
})

function DesktopRoute() {
  const { session, lounge, initialApp } = Route.useRouteContext()
  if (!session) return <GuestDesktop initialApp={lounge ? 'Lounge' : initialApp ?? 'Handbook'} />
  return <DesktopSession key={session.userId} userId={session.userId} />
}

function GuestDesktop({ initialApp }: { initialApp: 'Handbook' | 'Lounge' | 'Radio' }) {
  const [greet, setGreet] = useState(false)
  useEffect(() => {
    if (initialApp !== 'Handbook' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    try {
      if (localStorage.getItem('shiba.guest.greeted')) return
      localStorage.setItem('shiba.guest.greeted', '1')
      setGreet(true)
    } catch { return }
  }, [initialApp])
  return <div data-lounge-theme="dark" className="contents">
    <Console initiallyPowered guest greet={greet} initialApp={initialApp} lounge={<Gate />} />
  </div>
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
