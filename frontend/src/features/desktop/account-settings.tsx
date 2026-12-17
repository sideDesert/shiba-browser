import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
  const client = useQueryClient()
  const { data: saved, isError, refetch } = useQuery({
    queryKey: ['profile'], queryFn: ({ signal }) => api.get('/api/profile', profileSchema, { signal }),
  })
  const [draft, setDisplayName] = useState<string>()
  const displayName = draft ?? (saved ? saved.displayName : '')
  const upload = useMutation({ mutationFn: uploadPicture })
  const updateProfile = useMutation({
    mutationFn: (update: Record<string, string>) => api.patch('/api/profile', update, profileSchema),
    onSuccess: async profile => {
      await client.cancelQueries({ queryKey: ['profile'] })
      client.setQueryData(['profile'], profile)
    },
  })
  const [picture, setPicture] = useState<File>()
  const [previewUrl, setPreviewUrl] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<'photo' | 'save'>()
  const busy = Boolean(pending)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const url = picture ? URL.createObjectURL(picture) : ''
    setPreviewUrl(url)
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [picture])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setError('')
    const name = profileSchema.shape.displayName.safeParse(displayName)
    if (!name.success) {
      setError('Enter a shorter display name.')
      return
    }
    setPending(picture ? 'photo' : 'save')
    try {
      const update: Record<string, string> = { displayName: name.data }
      if (picture) update.avatarUrl = await upload.mutateAsync(picture)
      setPending('save')
      await updateProfile.mutateAsync(update)
      setPicture(undefined)
      if (fileInput.current) fileInput.current.value = ''
      setDisplayName(undefined)
      setNotice('Profile saved.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Couldn’t save your profile. Try again.')
    } finally {
      setPending(undefined)
    }
  }

  const dirty = Boolean(saved && (displayName !== saved.displayName || picture))
  return <div className="settings-account">
    {saved ? <form onSubmit={save} className="settings-profile">
      <Avatar size="large" name={saved.displayName} src={previewUrl || saved.avatarUrl} />
      <Field label="Display name"><Input autoComplete="nickname" value={displayName} onValueChange={setDisplayName} maxLength={100} required disabled={busy} /></Field>
      {canUploadPictures && <PhotoInput label="Upload profile picture" ref={fileInput} disabled={busy} onFileChange={file => {
        setPicture(file)
        setError('')
        setNotice('')
      }} onInvalidFile={message => { setPicture(undefined); setError(message) }} />}
      {error && <Feedback tone="error">{error}</Feedback>}
      <ActionGroup>
        <Button type="submit" variant="primary" disabled={!dirty || busy}>{pending === 'photo' ? 'Uploading photo…' : busy ? 'Saving…' : 'Save changes'}</Button>
        {notice && <Feedback as="span">{notice}</Feedback>}
      </ActionGroup>
    </form> : isError ? <div><Feedback tone="error" onRetry={() => { void refetch() }}>Couldn’t load your profile.</Feedback></div>
      : <Skeleton label="Loading profile…" artClassName="settings-profile">
        <SkeletonBlock className="size-[38px] rounded-full" />
        <SkeletonBlock className="h-2.5 w-20" />
        <SkeletonBlock className="h-9" />
        {canUploadPictures && <><SkeletonBlock className="h-2.5 w-28" /><SkeletonBlock className="h-7 w-40 max-w-full" /></>}
        <SkeletonBlock className="h-8 w-24" />
      </Skeleton>}
    <form action="/auth/logout" method="post">
      <Button type="submit"><LogoutIcon size={15} aria-hidden="true" />Sign out</Button>
    </form>
  </div>
}
