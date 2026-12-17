import { Button } from '../components/ui/button'
import { createFileRoute, Link, notFound, useRouter, useRouterState } from '@tanstack/react-router'
import { getRoomForMember } from '../features/rooms/room-access'
import { ScreeningRoomPending } from '../features/rooms/screening-room-pending'
import { ScreeningRoom } from '../features/rooms/screening-room'

export const Route = createFileRoute('/_desktop/rooms/$roomId')({
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  validateSearch: (search): { chat?: true } => ({ chat: search.chat === true ? true : undefined }),
  loader: async ({ params, context }) => {
    const room = await context.queryClient.fetchQuery({
      queryKey: ['access', context.session.userId, params.roomId], gcTime: 0,
      queryFn: () => getRoomForMember({ data: params.roomId }),
    })
    if (!room) throw notFound()
    return room
  },
  head: ({ loaderData }) => ({ meta: [{ title: (loaderData ? loaderData.name : 'Screening Room') + ' · Shiba' }] }),
  pendingMs: 180,
  pendingMinMs: 0,
  pendingComponent: ScreeningRoomPending,
  component: Room,
  notFoundComponent: () => <RoomIssue missing />,
  errorComponent: () => <RoomIssue />,
})

declare module '@tanstack/react-router' {
  interface HistoryState { roomChatOrigin?: string }
}

function Room() {
  const { history } = useRouter()
  const origin = useRouterState({ select: state => state.location.state.roomChatOrigin })
  const room = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return <ScreeningRoom key={room.id} room={room} open={Boolean(search.chat)} setOpen={open => {
    if (!open && origin === room.id && history.canGoBack()) {
      history.back()
      return
    }
    void navigate({ search: open ? { chat: true } : {}, state: { roomChatOrigin: open ? room.id : undefined },
      replace: !open, resetScroll: false })
  }} />
}

function RoomIssue({ missing = false }: { missing?: boolean }) {
  const router = useRouter()
  return <section className="grid content-center justify-items-start gap-3 p-5 text-sm">
    <h1 className="text-lg">{missing ? 'Room unavailable' : 'Couldn’t load this room'}</h1>
    <p>{missing ? 'This room does not exist or you are not a member.' : 'The room service is unavailable.'}</p>
    {!missing && <Button onClick={() => router.invalidate()}>Retry</Button>}
    <Link to="/" className="underline underline-offset-2">Return to Desktop</Link>
  </section>
}
