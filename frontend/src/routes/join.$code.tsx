import { RoutePending } from '../features/auth/route-pending'
import { BrandMark } from '../components/ui/brand-mark'
import { Feedback } from '../components/ui/feedback'
import { useState } from 'react'
import { Button } from '../components/ui/button'
import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { requireDesktopSession } from '../features/auth/require-session'
import { roomDestination } from '../features/auth/login-state'
import { LiveApiError, liveApi } from '../features/rooms/live-api'

export const Route = createFileRoute('/join/$code')({
  beforeLoad: async ({ params }) => {
    const path = roomDestination('/join/' + params.code)
    if (!path) throw notFound()
    await requireDesktopSession(path)
  },
  headers: () => ({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }),
  pendingMs: 180,
  pendingMinMs: 0,
  pendingComponent: () => <RoutePending label="Opening invitation…" />,
  component: JoinRoom,
})

function JoinRoom() {
  const { code } = Route.useParams()
  const navigate = Route.useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function join() {
    setPending(true)
    setError('')
    try {
      const room = await liveApi.joinRoom(code).catch(async issue => {
        if (!(issue instanceof LiveApiError) || issue.code !== 'already_member') throw issue
        const existing = (await liveApi.listRooms()).find(entry => entry.inviteCode === code)
        if (!existing) throw issue
        return existing
      })
      await navigate({ to: '/rooms/$roomId', params: { roomId: room.id }, replace: true })
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Couldn’t join this room.')
    } finally { setPending(false) }
  }
  return <main className="grid min-h-dvh place-items-center p-4 text-(--text)">
    <section className="w-full max-w-sm overflow-hidden rounded-2xl border border-(--rim) bg-(--workbench)" aria-label="Room invitation">
      <div className="h-36 bg-cover bg-center" style={{ backgroundImage: 'var(--rooms-art)' }} />
      <div className="grid gap-4 p-6">
        <span className="flex items-center gap-2 font-medium"><BrandMark size={26} />Shiba</span>
        <div><h1 className="text-2xl tracking-tight">Room invitation</h1>
          <p className="mt-1 text-sm text-(--muted)">Join this room to chat and watch together.</p></div>
        {error && <Feedback tone="error">{error}</Feedback>}
        <Button className="min-h-11" variant="primary" onClick={join} disabled={pending}>{pending ? 'Joining…' : 'Join room'}</Button>
        <Link to="/" className="grid min-h-11 place-items-center text-sm underline underline-offset-4">Back to Shiba</Link>
      </div>
    </section>
  </main>
}
