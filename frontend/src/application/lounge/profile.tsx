import { useEffect, useRef, useState } from 'react'
import { UserRoundedIcon } from '@solar-icons/react/linear'
import { AnalogButton } from '../../components/ui/analog-button'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { Icon } from './aqua/icons'
import { Key } from '../../components/ui/aqua-key'
import { OsTooltip } from '../../components/ui/os-tooltip'

import { submitLogout } from '../../features/desktop/logout'
import type { AccountSource } from '../service/account-preview'

export function Profile({ account }: { account: AccountSource }) {
  const { profile, setActive } = account
  const email = profile.phase === 'ready' ? profile.email : undefined
  const domain = email ? email.lastIndexOf('@') : -1
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    function outside(e: Event) {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside, options)
    document.addEventListener('focusin', outside, options)
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      const trigger = root.current && root.current.querySelector('button')
      if (trigger) trigger.focus()
    }, options)
    return () => controller.abort()
  }, [open])
  useEffect(() => {
    if (!open) return
    setActive(true)
    return () => setActive(false)
  }, [open, setActive])
  return <div ref={root} className="relative flex">
    <OsTooltip label="Profile" disabled={open}>
      <AnalogButton size="window" light="amber" label="Lounge profile" aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <UserRoundedIcon size={16} aria-hidden />
      </AnalogButton>
    </OsTooltip>
    {open && <div role="group" aria-label="Lounge account" className="aq-unit absolute right-0 top-full mt-(--space-4)
      grid gap-(--space-8) p-(--space-8) pb-(--space-10) w-[min(85cqw,22rem)] rounded-(--radius-lg)
      shiba-faceplate [background:var(--faceplate-texture)]
      [box-shadow:inset_0_1px_var(--window-edge),0_0_0_1px_var(--hardware-ink),0_2px_0_1px_var(--tomoshibi-bezel),0_6px_12px_var(--lounge-shadow)]
      [--lounge-control-font-size:var(--type-control)]">
      <GlyphScreen size="compact" density="fine">
        <div className="flex items-center gap-(--space-8) py-(--space-4)">
          <span className="flex shrink-0 text-xl"><Icon name="star" /></span>
          <div className="grid min-w-0 gap-(--space-4) wrap-anywhere [font-family:'Shiba_Matrix',monospace] font-normal">
            <span className="text-xl leading-tight">{profile.phase === 'ready' ? profile.displayName : profile.phase === 'loading' ? 'Loading…' : 'Profile unavailable'}</span>
            {email && <span className="text-base leading-tight opacity-85">
              {domain > 0 ? <>{email.slice(0, domain)}<wbr />{email.slice(domain)}</> : email}
            </span>}
            {profile.phase === 'failed' && <Key onClick={profile.retry}>Retry</Key>}
          </div>
        </div>
      </GlyphScreen>
      <form method="post" action="/auth/logout" className="grid" onSubmit={event => submitLogout(event, account.logout)}>
        <Key type="submit">Log out</Key>
      </form>
    </div>}
  </div>
}
