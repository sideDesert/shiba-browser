import { useRouteContext } from '@tanstack/react-router'
import { ActionGroup } from '../../components/ui/toolbar'
import { Feedback } from '../../components/ui/feedback'
import { Field } from '../../components/ui/field'
import { PhotoInput } from '../../components/ui/photo-input'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { LogoutIcon } from '@solar-icons/react/linear'
import { api } from '../../lib/api'
import { Skeleton, SkeletonBlock } from '../../components/ui/skeleton'
import { Avatar } from '../../components/ui/avatar'
import { uploadPicture } from '../images/upload-picture'
import { profileSchema } from './profile'

export function AccountSettings() {
  const canUploadPictures = useRouteContext({ from: '/_desktop', select: context => context.session.canUploadPictures })
  const [saved, setSaved] = useState<{ displayName: string; avatarUrl: string }>()
  const [displayName, setDisplayName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [picture, setPicture] = useState<File>()
  const [previewUrl, setPreviewUrl] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<'photo' | 'save'>()
  const busy = Boolean(pending)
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

  useEffect(() => {
    const url = picture ? URL.createObjectURL(picture) : ''
    setPreviewUrl(url)
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [picture])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setError('')
    const input = profileSchema.safeParse({ displayName, avatarUrl: picture ? '' : avatarUrl })
    if (!input.success) {
      setError('Enter a shorter display name and an HTTPS picture URL, or leave the URL blank.')
      return
    }
    setPending(picture ? 'photo' : 'save')
    try {
      const uploadedUrl = picture ? await uploadPicture(picture) : input.data.avatarUrl
      setPending('save')
      const profile = await api.patch('/api/profile', { ...input.data, avatarUrl: uploadedUrl }, profileSchema)
      setPicture(undefined)
      if (fileInput.current) fileInput.current.value = ''
      setSaved(profile)
      setDisplayName(profile.displayName)
      setAvatarUrl(profile.avatarUrl)
      setNotice('Profile saved.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Couldn’t save your profile. Try again.')
    } finally {
      setPending(undefined)
    }
  }

  const dirty = Boolean(saved && (displayName !== saved.displayName || avatarUrl !== saved.avatarUrl || picture))
  return <div className="settings-account">
    {saved ? <form onSubmit={save} className="settings-profile">
      <Avatar size="large" name={saved.displayName} src={previewUrl || saved.avatarUrl} />
      <Field label="Display name"><Input autoComplete="nickname" value={displayName} onValueChange={setDisplayName} maxLength={100} required disabled={busy} /></Field>
      {canUploadPictures && <PhotoInput label="Upload profile picture" ref={fileInput} disabled={busy} onFileChange={file => {
        setPicture(file)
        setError('')
        setNotice('')
      }} onInvalidFile={message => { setPicture(undefined); setError(message) }} />}
      <Field label="Profile picture URL"><Input type="url" value={avatarUrl} onValueChange={setAvatarUrl} placeholder="https://…" maxLength={2048} disabled={busy || Boolean(picture)} /></Field>
      {error && <Feedback tone="error">{error}</Feedback>}
      <ActionGroup>
        <Button type="submit" variant="primary" disabled={!dirty || busy}>{pending === 'photo' ? 'Uploading photo…' : busy ? 'Saving…' : 'Save changes'}</Button>
        {notice && <Feedback as="span">{notice}</Feedback>}
      </ActionGroup>
    </form> : error ? <div><Feedback tone="error" onRetry={() => { setError(''); setAttempt(attempt + 1) }}>{error}</Feedback></div>
      : <Skeleton label="Loading profile…" artClassName="settings-profile">
        <SkeletonBlock className="size-[38px] rounded-full" />
        <SkeletonBlock className="h-2.5 w-20" />
        <SkeletonBlock className="h-9" />
        {canUploadPictures && <><SkeletonBlock className="h-2.5 w-28" /><SkeletonBlock className="h-7 w-40 max-w-full" /></>}
        <SkeletonBlock className="h-2.5 w-28" />
        <SkeletonBlock className="h-9" />
        <SkeletonBlock className="h-8 w-24" />
      </Skeleton>}
    <form action="/auth/logout" method="post">
      <Button type="submit"><LogoutIcon size={15} aria-hidden="true" />Sign out</Button>
    </form>
  </div>
}
