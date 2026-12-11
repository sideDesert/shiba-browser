import { useEffect, useState } from 'react'
import { liveApi, type LiveRoom } from './live-api'

export function useScreeningPresence(room?: LiveRoom) {
  const roomId = room && room.id
  const [live, setLive] = useState<boolean | undefined>(
    !room || room.presenceUnavailable ? undefined : (room.screeningViewers ?? 0) > 0,
  )
  useEffect(() => {
    if (!roomId) return
    const request = new AbortController()
    let pending = false
    async function refresh() {
      if (!roomId || document.hidden || pending) return
      pending = true
      try {
        const id = await liveApi.activeCall(roomId, request.signal)
        if (!request.signal.aborted) setLive(Boolean(id))
      } catch {
        if (!request.signal.aborted) setLive(undefined)
      } finally { pending = false }
    }
    void refresh()
    const timer = window.setInterval(refresh, 8000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      request.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [roomId])
  return live
}
