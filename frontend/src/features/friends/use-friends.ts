import { useEffect, useState } from 'react'
import { friendsApi } from './friends-api'
import type { Contacts } from './friends-schema'

export function useFriends(requestIds: string | undefined, active: boolean) {
  const [contacts, setContacts] = useState<Contacts>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!active && requestIds !== undefined) return
    const controller = new AbortController()
    let loading = false
    async function load() {
      if (loading || document.hidden) return
      loading = true
      try {
        const next = await friendsApi.list(controller.signal)
        if (!controller.signal.aborted) { setContacts(next); setError('') }
      } catch {
        if (!controller.signal.aborted) setError('Couldn’t load friends.')
      } finally { loading = false }
    }
    void load()
    document.addEventListener('visibilitychange', load)
    return () => { controller.abort(); document.removeEventListener('visibilitychange', load) }
  }, [revision, requestIds, active])
  return { contacts, error, refresh: () => { setError(''); setRevision(n => n + 1) } }
}
