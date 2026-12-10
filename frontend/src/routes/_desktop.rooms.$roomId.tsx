import { Button } from '@ui-sdk/react/button'
import { createFileRoute, Link, notFound, useRouter } from '@tanstack/react-router'
import { getRoomForMember } from '../features/rooms/room-access'
import { ScreeningRoom } from '../features/rooms/screening-room'

export const Route = createFileRoute('/_desktop/rooms/$roomId')({
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  validateSearch: (search): { chat?: true } => ({ chat: search.chat === true ? true : undefined }),
  loader: async ({ params }) => {
    const room = await getRoomForMember({ data: params.roomId })
    if (!room) throw notFound()
    return room
  },
  head: ({ loaderData }) => ({ meta: [{ title: (loaderData ? loaderData.name : 'Screening Room') + ' · Shiba' }] }),
  component: Room,
  notFoundComponent: () => <RoomIssue missing />,
  errorComponent: () => <RoomIssue />,
})

function Room() {
  const room = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return <ScreeningRoom key={room.id} room={room} open={Boolean(search.chat)} setOpen={open => {
    void navigate({ search: open ? { chat: true } : {}, replace: true, resetScroll: false })
  }} />
}

function RoomIssue({ missing = false }: { missing?: boolean }) {
  const router = useRouter()
  return <section className="grid content-center justify-items-start gap-3 p-5 text-sm">
    <h1 className="text-lg">{missing ? 'Room unavailable' : 'Couldn’t load this room'}</h1>
    <p>{missing ? 'This room does not exist or you are not a member.' : 'The room service is unavailable.'}</p>
    {!missing && <Button className="shiba-button" onClick={() => router.invalidate()}>Retry</Button>}
    <Link to="/" className="underline underline-offset-2">Return to Desktop</Link>
  </section>
}
