import { GuestFrame, GuestWindow, heading } from './login-frame'
import { Input } from '../../components/ui/input'
import { useEffect, useState } from 'react'
import { Feedback } from '../../components/ui/feedback'
import { tiles, type IconName } from '../../application/lounge/aqua/icon-tiles'
import sprite from '../../application/lounge/aqua/aqua-mobile.webp'
import postcard from '../../application/cloud-post.webp'
import { TicketButton } from '../../components/ui/ticket-button'
import { loginMessage, type LoginSearch } from './login-state'

const steps: [IconName, string, string][] = [
  ['friends', 'Meet in Lounge', 'Create a room and invite friends, or join with a link.'],
  ['projector', 'Watch together', 'The host plays a video in a shared browser. Everyone sees the same screen.'],
  ['mail', 'Talk while you watch', 'Send messages or turn on your mic and camera.'],
]

export function LoginPage({ error, next }: LoginSearch) {
  const [pending, setPending] = useState(false)
  const radio = next === '/?app=radio'
  useEffect(() => {
    const restore = () => setPending(false)
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])
  return (
    <GuestFrame>
      <GuestWindow title={radio ? 'RADIO SIGN-IN' : next ? 'ROOM SIGN-IN' : 'GETTING STARTED'}>
        <section aria-labelledby="login-title" className="login-panel grid grid-rows-[1fr_auto] select-none">
          <div className="grid gap-4 p-2 sm:grid-cols-[42%_1fr] sm:gap-7">
            <img src={postcard} alt="" draggable={false} className="h-20 w-full rounded-md object-cover object-[40%_62%] sm:h-full sm:[contain:size] sm:min-h-0 sm:max-h-[30rem] [@media(max-height:750px)_and_(width<640px)]:hidden" />
            <div className="self-center px-2 pb-2 sm:py-6 sm:pl-0 sm:pr-6">
              <h1 id="login-title" className={heading}>
                {radio ? 'Sign in to listen to Radio' : next ? 'Sign in to join your room' : 'Welcome to Shiba'}
              </h1>
              <ul className="mt-3 grid gap-2 sm:mt-4 sm:gap-4 [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:gap-2">
                {steps.map(([icon, title, copy]) => <li key={icon} className="flex items-center gap-3">
                  <span className="size-9 shrink-0 bg-size-[400%] bg-no-repeat sm:size-11" aria-hidden="true"
                    style={{ ...tiles.get(icon), backgroundImage: 'url(' + sprite + ')' }} />
                  <div>
                    <strong className="text-base sm:text-lg">{title}</strong>
                    <p className="text-sm leading-snug sm:text-base text-(--hardware-steel-face)">{copy}</p>
                  </div>
                </li>)}
              </ul>
              {error && <Feedback tone="error" size="callout" className="mt-2 border-s-3 text-(--status-danger-text-light)">{loginMessage(error)}</Feedback>}
            </div>
          </div>
          <footer className="grid px-4 py-3 sm:justify-items-end sm:px-6">
            <form id="google-sign-in" className="grid" action="/auth/google" method="get" onSubmit={event => {
              if (pending) event.preventDefault()
              else setPending(true)
            }}>
              {next && <Input kind="hidden" name="next" value={next} />}
              <TicketButton compact disabled={pending}>{pending ? 'Connecting to Google…' : 'Continue with Google'}</TicketButton>
              {pending && <Feedback className="sr-only">Connecting to Google…</Feedback>}
            </form>
          </footer>
        </section>
      </GuestWindow>
    </GuestFrame>
  )
}
