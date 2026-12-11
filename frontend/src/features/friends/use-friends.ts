import { useEffect, useState } from 'react'
import { friendsApi } from './friends-api'
import type { Contacts } from './friends-schema'

export function useFriends() {
  const [contacts, setContacts] = useState<Contacts>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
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
    const timer = window.setInterval(load, 30000)
    document.addEventListener('visibilitychange', load)
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', load) }
  }, [revision])
  return { contacts, error, refresh: () => { setError(''); setRevision(n => n + 1) } }
}
