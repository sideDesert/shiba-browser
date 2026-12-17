import { Input } from '../../components/ui/input'
import { useEffect, useState } from 'react'
import { Feedback } from '../../components/ui/feedback'
import { BrandMark } from '../../components/ui/brand-mark'
import { TicketButton } from '../../components/ui/ticket-button'
import { loginMessage, type LoginSearch } from './login-state'

export function LoginPage({ error, next }: LoginSearch) {
  const [pending, setPending] = useState(false)
  useEffect(() => {
    const restore = () => setPending(false)
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])
  return (
    <div className="login-desktop grid min-h-dvh place-items-center px-4 py-8 [background:var(--canvas)_var(--desktop-art)_center_/_cover_no-repeat]">
      <section aria-labelledby="login-title" className="login-panel w-full max-w-sm p-7 sm:p-8 [color:var(--text)] [background:var(--workbench)]
        [border:1px_solid_var(--rim)] rounded-lg [box-shadow:0_12px_40px_var(--login-card-default-shadow)]
        [overflow-wrap:anywhere]">
        <div className="mb-7 flex items-center gap-2.5">
          <BrandMark size={34} />
          <span className="text-[23px] font-semibold tracking-tight">shiba</span>
        </div>
        <h1 id="login-title" className="text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="login-description [margin-block:6px_24px] [color:var(--muted)] text-[0.9375rem] leading-[1.5]">Use your Google account to join Shiba.</p>
        {error && <Feedback tone="error" className="login-error [margin-block:6px_24px] [color:var(--text)] text-[0.9375rem] leading-[1.5] ps-[12px]
        [border-inline-start:3px_solid_var(--accent)]">{loginMessage(error)}</Feedback>}
        <form action="/auth/google" method="get" onSubmit={event => {
          if (pending) event.preventDefault()
          else setPending(true)
        }}>
          {next && <Input kind="hidden" name="next" value={next} />}
          <TicketButton disabled={pending}>{pending ? 'Connecting to Google…' : 'Continue with Google'}</TicketButton>
          {pending && <Feedback className="sr-only">Connecting to Google…</Feedback>}
        </form>
      </section>
    </div>
  )
}
