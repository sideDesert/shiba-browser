import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Input } from '@ui-sdk/react/input'
import { LogoutIcon } from '@solar-icons/react/linear'
import { api } from '../../lib/api'
import { ConversationAvatar } from '../rooms/chat/conversation-avatar'
import { profileSchema } from './profile'

export function AccountSettings() {
  const [saved, setSaved] = useState<{ displayName: string; avatarUrl: string }>()
  const [displayName, setDisplayName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/api/profile', profileSchema, { signal: controller.signal }).then(profile => {
      if (controller.signal.aborted) return
      setSaved(profile)
      setDisplayName(profile.displayName)
      setAvatarUrl(profile.avatarUrl)
    }).catch(() => {
      if (!controller.signal.aborted) setError('Couldn’t load your profile.')
    })
    return () => controller.abort()
  }, [attempt])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setError('')
    const input = profileSchema.safeParse({ displayName, avatarUrl })
    if (!input.success) {
      setError('Enter a shorter display name and an HTTPS picture URL, or leave the URL blank.')
      return
    }
    setBusy(true)
    try {
      const profile = await api.patch('/api/profile', input.data, profileSchema)
      setSaved(profile)
      setDisplayName(profile.displayName)
      setAvatarUrl(profile.avatarUrl)
      setNotice('Profile saved.')
    } catch {
      setError('Couldn’t save your profile. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const dirty = Boolean(saved && (displayName !== saved.displayName || avatarUrl !== saved.avatarUrl))
  return <div className="settings-account">
    {saved ? <form onSubmit={save} className="settings-profile">
      <ConversationAvatar name={saved.displayName} portrait={saved.avatarUrl} />
      <label>Display name<Input autoComplete="nickname" value={displayName} onValueChange={setDisplayName} maxLength={100} required disabled={busy} /></label>
      <label>Profile picture URL<Input type="url" value={avatarUrl} onValueChange={setAvatarUrl} placeholder="https://…" maxLength={2048} disabled={busy} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="settings-profile-actions">
        <Button type="submit" className="shiba-button" data-variant="primary" disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
        {notice && <span role="status">{notice}</span>}
      </div>
    </form> : error ? <div><p role="alert">{error}</p><Button className="shiba-button" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Retry</Button></div>
      : <p role="status">Loading profile…</p>}
    <form action="/auth/logout" method="post">
      <Button type="submit" className="shiba-button"><LogoutIcon size={15} aria-hidden="true" />Sign out</Button>
    </form>
  </div>
}
