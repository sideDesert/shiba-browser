import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from '../../components/ui/toast'
import { pingOnce } from '../../shared/audio/use-sound'
import { liveApi, type LiveRoom } from '../rooms/live-api'
import { activeCall } from '../rooms/room-queries'

export function useDirectSession(userId: string | undefined, review: () => void, select: (id: string) => void) {
  const client = useQueryClient()
  const key = ['direct-session', userId]
  const [owned, setOwned] = useState<string>()
  const [dismissed, setDismissed] = useState<string>()
  const { data: result, refetch } = useQuery({
    queryKey: key, queryFn: ({ signal }) => liveApi.directSession(signal, owned),
    enabled: !!userId && typeof window !== 'undefined', retry: false,
    refetchInterval: query => query.state.data ? 2000 : 5000,
    refetchIntervalInBackground: true,
  })
  const change = useMutation({
    mutationFn: liveApi.changeDirect,
    onSuccess: async next => {
      await client.cancelQueries({ queryKey: key })
      client.setQueryData(key, next)
      if (!next) setOwned(undefined)
      else {
        setOwned(next.id)
        select(next.peer)
      }
    },
    onError: error => { toast.error(error.message); void refetch() },
  })
  const session = result && (result.declined || result.id === dismissed) ? null : result
  const incoming = session && !session.outgoing && !session.accepted ? session : undefined
  const open = useEffectEvent(review)
  useEffect(() => {
    if (!incoming) return
    const id = 'direct-' + incoming.id
    void pingOnce([incoming.id], 'invite')
    toast.info(incoming.guest ? incoming.name + ' invited you to join an ongoing call' : incoming.mode === 'call' ? incoming.name + ' is calling' : incoming.name + ' invited you to watch', {
      id, duration: 45000, action: { label: 'View', onAction: () => open() },
    })
    return () => toast.dismiss(id)
  }, [incoming])

  const mine = session && session.id === owned ? session : undefined
  const active = mine && (mine.accepted || (mine.outgoing && mine.roomReady)) ? mine : undefined
  const room: LiveRoom | undefined = active && {
    id: active.id, name: active.name, role: active.outgoing ? 'admin' : 'member', memberCount: active.accepted ? 2 : 1,
  }
  const waiting = active && !active.outgoing ? active.id : undefined
  const ready = useQuery({
    ...activeCall(waiting ?? ''), enabled: !!waiting, retry: false, gcTime: 0,
    refetchInterval: query => query.state.data ? false : 1000,
  })
  const mode = active && (active.outgoing ? active.mode : ready.data ? 'join' as const : undefined)
  const label = !session ? 'Call / Screen' : !mine ? 'View call' : active ? 'Connecting…' : 'Calling…'
  const end = () => {
    if (!session || change.isPending) return
    const { id } = session
    setDismissed(id)
    setOwned(undefined)
    const finish = (next: typeof result) => {
      const current = client.getQueryData<typeof result>(key)
      if (!current || current.id !== id || current.accepted !== session.accepted) return false
      void client.cancelQueries({ queryKey: key })
      client.setQueryData(key, next)
      return true
    }
    void liveApi.changeDirect({ action: 'end', id }).then(finish, error => {
      if (!finish(null)) return
      toast.error(error.message)
      void refetch()
    }).finally(() => setDismissed(previous => previous === id ? undefined : previous))
  }
  useEffect(() => {
    if (!owned) return
    if (session !== undefined && (!session || owned !== session.id)) {
      setOwned(undefined)
      toast.info(result && result.declined && result.id === owned ? result.name + ' declined the call' : 'Direct call ended.')
      return
    }
    const leave = () => { void liveApi.changeDirect({ action: 'end', id: owned }).catch(() => {}) }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [owned, session, result])
  return { session, label, owned: !!mine, room, mode, end, busy: change.isPending, act: change.mutate }
}

export function useConnectDirect(id: string | undefined, mode: 'call' | 'screening' | 'join' | undefined,
  start: (mode: 'call' | 'screening' | 'join') => void) {
  const started = useRef<string>(undefined)
  useEffect(() => {
    if (!id) {
      started.current = undefined
      return
    }
    if (!mode || started.current === id) return
    started.current = id
    start(mode)
  }, [id, mode, start])
}
