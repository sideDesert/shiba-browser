import { tiles, type IconName } from '../application/lounge/aqua/icon-tiles'
import sprite from '../application/lounge/aqua/aqua-mobile.webp'
import postcard from '../application/cloud-post.webp'
import { Input } from '../components/ui/input'
import { TicketButton } from '../components/ui/ticket-button'
const steps: [IconName, string, string][] = [
  ['friends', 'Meet in Lounge', 'Create a room and invite friends, or join with a link.'],
  ['projector', 'Watch together', 'The host plays a video in a shared browser. Everyone sees the same screen.'],
  ['mail', 'Talk while you watch', 'Send messages or turn on your mic and camera.'],
]

export function Gate() {
  return (
    <div className="guest-window h-full overflow-auto @container">
      <section
        aria-labelledby="login-title"
        className="login-panel h-full grid grid-rows-[minmax(0,1fr)_auto] select-none"
      >
        <div className="grid overflow-auto gap-4 p-2 @lg:grid-cols-[42%_1fr] @lg:gap-7">
          <img
            src={postcard}
            alt=""
            draggable={false}
            className="h-20 [@media(max-height:720px)]:max-lg:hidden w-full rounded-md object-cover object-[40%_62%] @lg:h-full @lg:[contain:size] @lg:min-h-0  "
          />
          <div className="self-center px-2 pb-2 @lg:py-6 @lg:pl-0 @lg:pr-6">
            <h1
              id="login-title"
              className="text-balance text-2xl font-bold leading-tight tracking-tight @lg:text-3xl @3xl:text-4xl"
            >
              Welcome to Lounge
            </h1>
            <ul className="mt-3 grid gap-2 @lg:mt-4 @lg:gap-4 [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:gap-2">
              {steps.map(([icon, title, copy]) => (
                <li key={icon} className="flex items-center gap-3">
                  <span
                    className="size-9 shrink-0 bg-size-[400%] bg-no-repeat @lg:size-11"
                    aria-hidden="true"
                    style={{ ...tiles.get(icon), backgroundImage: 'url(' + sprite + ')' }}
                  />
                  <div>
                    <strong className="text-base @lg:text-lg">{title}</strong>
                    <p className="text-sm leading-snug @lg:text-base text-(--hardware-steel-face)">{copy}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <footer className="window-footer flex items-center justify-between gap-2 px-4 py-3 pointer-coarse:pe-(--space-24) @lg:px-6">
          <a className="text-sm text-inherit underline decoration-current focus-visible:outline-current" href="/privacy" target="_blank" rel="noreferrer">Privacy</a>
          <form className="grid" action="/auth/google" method="get">
            <Input kind="hidden" name="next" value="/?app=lounge" />
            <TicketButton compact>Continue with Google</TicketButton>
          </form>
        </footer>
      </section>
    </div>
  )
}
