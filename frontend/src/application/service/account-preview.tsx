import { submitLogout } from '../../features/desktop/logout'
import { useMutation, useQuery } from '@tanstack/react-query'
import { initialAccount, updateAccount, type Draft } from './account-state'
import { accountActions, accountRow } from './service-classes'
import { useEffect, useReducer, useRef, useState } from 'react'
import navigation from './settings-navigation.json'
import { Button } from '../../components/ui/button'
import { GlyphPortrait } from '../../components/ui/glyph-portrait'
import { GlyphInput } from '../../components/ui/glyph-input'
import { ActionLabel } from './selection-label'
import { ScreenMessage } from './screen-message'
import { GlyphText } from '../../components/ui/glyph-text'
import { PictureFile } from '../../components/ui/photo-input'

const [nameLabel, photoLabel, emailLabel, logoutLabel] = navigation.tabs.find(tab => tab.id === 'account')!.contents!

export type AccountSource = {
  profile:
    | { phase: 'loading' }
    | { phase: 'failed'; retry: () => void }
    | { phase: 'ready'; displayName: string; avatarUrl: string; email?: string }
  setActive: (active: boolean) => void
  canUpload: boolean
  save: (draft: Draft) => Promise<void>
  browserStatus: (signal: AbortSignal) => Promise<{ is_active: boolean }>
  deleteData: (target: 'browser' | 'account') => Promise<void>
  logout?: () => void | Promise<void>
}

export function useAccount(source?: AccountSource, guest = false) {
  const [sample, save] = useState<Draft>({ name: 'Rowan' })
  const saved = source && source.profile
  const profile: Draft = saved && saved.phase === 'ready' ? { name: saved.displayName, portrait: saved.avatarUrl || undefined } : sample
  const [state, dispatch] = useReducer(updateAccount, initialAccount)
  const signedOut = guest || state.phase === 'signed-out'
  const draft = signedOut ? profile : state.changes ?? profile
  const busy = state.phase === 'saving' || state.phase === 'reading-image'
  const destination = state.phase === 'confirming' || state.phase === 'saving' ? state.destination : undefined
  const dirty = draft.name !== profile.name || draft.portrait !== profile.portrait
  const notify = (message: string) => dispatch({ type: 'error', message })
  async function commit(exit?: () => void) {
    if (busy || signedOut || !state.changes) return
    const next = { ...draft, name: draft.name.trim() }
    dispatch({ type: 'save' })
    try {
      if (source) await source.save(next)
      else save(next)
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not save')
      return
    }
    dispatch({ type: 'saved' })
    if (exit) exit()
  }
  return {
    guest, source, draft, dirty, commit, notify, signedOut, busy, dispatch, destination,
    prompt: destination !== undefined,
    notice: state.phase === 'editing' ? state.notice : undefined,
    edit: (draft: Draft) => dispatch({ type: 'edit', draft }),
    clear: () => dispatch({ type: 'clear' }),
  }
}

type Account = ReturnType<typeof useAccount>

export function AccountPreview({ account }: { account: Account }) {
  const { draft, signedOut } = account
  return <figure className="account-card grid justify-items-center gap-[2cqw] mr-[6cqw] min-w-0 grid-cols-1 [--pitch:.36cqw]">
    <div className="account-portrait w-[19cqw]">
      <GlyphPortrait alt="" src={signedOut ? undefined : draft.portrait} />
    </div>
    <GlyphText emphasis="peak">{account.source && account.source.profile.phase !== 'ready' ? 'PROFILE' : signedOut ? 'SIGNED OUT' : draft.name.trim().toUpperCase() || 'PROFILE'}</GlyphText>
  </figure>
}

export function Action({ children, run, disabled }: { children: string; run: () => void; disabled?: boolean }) {
  return <Button size="settings" disabled={disabled} aria-label={children} onClick={run}>
    <ActionLabel peak>{children.toUpperCase()}</ActionLabel>
  </Button>
}

export function AccountData({ source, active, back }: { source: AccountSource; active: boolean; back: () => void }) {
  const [target, select] = useState<'browser' | 'account'>()
  const status = useQuery({
    queryKey: ['profile', 'browser'],
    queryFn: ({ signal }) => source.browserStatus(signal),
    retry: false, enabled: active, refetchOnReconnect: true,
  })
  const deletion = useMutation({
    mutationFn: source.deleteData,
    onSuccess: (_, deleted) => {
      if (deleted === 'browser') {
        select(undefined)
        void status.refetch()
      }
    },
  })
  if (target) return <>
    <ScreenMessage>{target === 'account'
      ? 'Permanently delete your account, messages and browser data?'
      : 'Stop your browser and permanently erase its saved site data and logins?'}</ScreenMessage>
    {deletion.error && <ScreenMessage alert>{deletion.error.message}</ScreenMessage>}
    <Action disabled={deletion.isPending} run={() => { deletion.reset(); select(undefined) }}>Cancel</Action>
    <Action disabled={deletion.isPending} run={() => deletion.mutate(target)}>
      {target === 'account' ? 'Confirm account deletion' : 'Confirm browser reset'}
    </Action>
  </>
  return <>
    <Action run={back}>Back to account</Action>
    {deletion.isSuccess && <ScreenMessage>Browser reset requested</ScreenMessage>}
    {status.isError ? <Action run={() => void status.refetch()}>Retry browser status</Action>
      : <GlyphText>{status.isPending ? 'CHECKING BROWSER' : status.data.is_active ? 'BROWSER ACTIVE' : 'BROWSER INACTIVE'}</GlyphText>}
    <Action run={() => select('browser')}>Reset browser</Action>
    <Action run={() => select('account')}>Delete account</Action>
  </>
}

export function AccountControls({ account, active, onExit }: { account: Account; active: boolean; onExit: () => void }) {
  const { draft, edit, source, prompt, notice, notify, signedOut, dirty, busy, dispatch } = account
  const [dataOpen, setDataOpen] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const setActive = source && source.setActive
  useEffect(() => {
    if (!active || !setActive) return
    setActive(true)
    return () => setActive(false)
  }, [active, setActive])
  const logout = <div className={accountActions + ' justify-between flex-wrap'}>
      {source && <Action disabled={busy || dirty} run={() => setDataOpen(true)}>Manage data</Action>}
      {source ? <form method="post" action="/auth/logout" onSubmit={event => submitLogout(event, source.logout)}>
        <Button type="submit" size="settings" disabled={busy || dirty} aria-label={logoutLabel}>
          <ActionLabel peak>{logoutLabel.toUpperCase()}</ActionLabel>
        </Button>
      </form> : <Action disabled={busy || dirty} run={() => dispatch({ type: 'sign-out' })}>{logoutLabel}</Action>}
    </div>
  if (source && source.profile.phase !== 'ready') return <>
    {source.profile.phase === 'failed' ? <Action run={source.profile.retry}>Retry profile</Action> : <GlyphText>LOADING PROFILE</GlyphText>}
    {logout}
  </>
  if (source && dataOpen) return <AccountData source={source} active={active} back={() => setDataOpen(false)} />
  if (account.guest) return <GlyphText>Sign in through Lounge</GlyphText>
  if (signedOut) return <Action run={() => dispatch({ type: 'sign-in' })}>Sign in with Google</Action>
  if (prompt) return <>
    <GlyphText>UNSAVED CHANGES</GlyphText>
    <Action disabled={busy} run={account.clear}>Stay</Action>
    <Action disabled={busy} run={() => { dispatch({ type: 'discard' }); onExit() }}>Discard</Action>
    <Action disabled={busy || !draft.name.trim()} run={() => void account.commit(onExit)}>Save</Action>
  </>
  return <>
    <div className={accountRow}>
      <GlyphText>{emailLabel.toUpperCase()}</GlyphText>
      <GlyphText emphasis="peak">{source ? (source.profile.phase === 'ready' && source.profile.email || 'Unavailable').toUpperCase() : 'ROWAN@EXAMPLE.COM'}</GlyphText>
    </div>
    <div className={accountRow}>
      <GlyphText>{nameLabel.toUpperCase()}</GlyphText>
      <GlyphInput aria-label={nameLabel} value={draft.name} disabled={busy} maxLength={source ? 100 : 24}
        onValueChange={name => edit({ ...draft, name })} />
    </div>
    {(!source || source.canUpload || draft.portrait) && <div className={accountRow}>
      <GlyphText>{photoLabel.toUpperCase()}</GlyphText>
      <PictureFile label="Avatar file" ref={file} notify={notify} onFile={async image => {
        dispatch({ type: 'read-image' })
        const bitmap = await createImageBitmap(image)
        bitmap.close()
        if (file.current) edit({ ...draft, portrait: image })
        else account.clear()
      }} />
      <div className={accountActions}>
        {(!source || source.canUpload) && <Action disabled={busy} run={() => { if (file.current) file.current.click() }}>Upload</Action>}
        {draft.portrait && <Action disabled={busy} run={() => edit({ ...draft, portrait: undefined })}>Remove</Action>}
      </div>
    </div>}
    <div className="account-feedback grid handheld:empty:hidden min-h-[3cqw] content-start gap-[1cqw]">
      {dirty && <Action disabled={busy || !draft.name.trim()} run={() => void account.commit()}>Save changes</Action>}
      {notice && <ScreenMessage>{notice}</ScreenMessage>}
    </div>
    {logout}
  </>
}
