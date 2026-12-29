import { TicketAction } from '../components/ui/ticket-button'
import { createFileRoute, Link, notFound, useRouter } from '@tanstack/react-router'
import { getRoomForMember } from '../features/rooms/room-access'
import { RoutePending } from '../features/auth/route-pending'

export const Route = createFileRoute('/_desktop/rooms/$roomId')({
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  validateSearch: (search): { chat?: true } => ({ chat: search.chat === true ? true : undefined }),
  loader: async ({ params, context }) => {
    if (!context.session) throw notFound()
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
  pendingComponent: () => <RoutePending label="Opening Lounge…" />,
  component: () => null,
  notFoundComponent: () => <RoomIssue missing />,
  errorComponent: () => <RoomIssue />,
})

function RoomIssue({ missing = false }: { missing?: boolean }) {
  const router = useRouter()
  return <section className="grid content-center justify-items-start gap-3 p-5 text-sm">
    <h1 className="text-lg">{missing ? 'Room unavailable' : 'Couldn’t load this room'}</h1>
    <p>{missing ? 'This room does not exist or you are not a member.' : 'The room service is unavailable.'}</p>
    {!missing && <TicketAction onClick={() => router.invalidate()}>Retry</TicketAction>}
    <Link to="/" className="underline underline-offset-2">Return to Desktop</Link>
  </section>
}
