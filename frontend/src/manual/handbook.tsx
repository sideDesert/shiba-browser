import { useEffect, useRef, useState } from 'react'
import { AltArrowLeftIcon, AltArrowRightIcon } from '@solar-icons/react/linear'
import { GlyphScreen } from '../components/ui/glyph-screen'
import { GlyphText } from '../components/ui/glyph-text'
import { TicketAction, TicketLink } from '../components/ui/ticket-button'
import { Button } from '../components/ui/button'
import { AnalogButton } from '../components/ui/analog-button'
import { BrandMark } from '../features/desktop/brand-mark'
import { coffeeUrl } from '../application/desert-commands'
import highway from '../application/pacific-highway.webp'
import art from '../application/last-chair.webp'
import type { DockApp } from '../application/desktop-dock'

const pages = [
  {
    name: 'Welcome',
    title: 'Welcome to Shiba OS',
    description: 'Shiba OS is a time-sharing operating system from Hibari Motor Works, built to bring friends together. Choose an app above for a tour, or open it from the dock.',
    film: '',
  },
  {
    name: 'Lounge',
    app: 'Lounge' as const,
    title: 'One browser for the whole room.',
    description: 'Start a screening in Lounge by Tomoshibi. Everyone shares one cloud browser, so when you play or rewind, friends see it too, even on a phone or tablet.',
    film: 'friday-night',
  },
  {
    name: 'Radio',
    app: 'Radio' as const,
    title: 'Radio runs on a shared clock',
    description: 'Tune in to The Groove for funk and disco, or try Velvet for oldies. Each station has its own host and schedule. If a friend tunes in halfway through a song, you’ll both hear the same verse.',
    film: 'radio',
  },
  {
    name: 'Settings',
    app: 'Settings' as const,
    title: 'Make Shiba your own',
    description: 'Use the numbered dial to switch sections. In System, toggle dial clicks or test the display. In Appearance, resize the dock and pick a wallpaper. Press Return to see your changes.',
    film: 'settings',
  },
  {
    name: 'SideDesert',
    href: coffeeUrl,
    title: 'A note from SideDesert',
    description: 'Enjoying Shiba OS? A coffee helps me keep building it. Thanks for spending time here.',
    film: 'desert',
  },
]

const number = (value: number) => String(value).padStart(2, '0')
type Props = { launch: (app: DockApp) => void; active: boolean; hidden: boolean }

export function Handbook({ active, hidden, launch }: Props) {
  const [index, setIndex] = useState(0)
  const chapter = useRef<HTMLElement>(null)
  const { name, film, href, app } = pages[index]
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const player = video.current
    if (!player) return
    if (active && !hidden) void player.play().catch(() => {})
    else player.pause()
  }, [active, hidden, film])

  function go(next: number) {
    const article = chapter.current
    if (article && article.parentElement) article.parentElement.scrollTop = article.offsetTop
    setIndex(next)
  }

  return <div className="relative flex flex-col h-full min-h-0 overflow-auto shiba-faceplate [background:var(--faceplate-texture)] scheme-dark text-(--hardware-ivory) [container-type:size]">
    <div className="mx-2 my-1">
      <GlyphScreen size="compact" density="fine">
        <nav aria-label="App chapters" className="@container/chapters grid grid-cols-4">
          {pages.slice(1).map((chapter, i) => {
            const selected = chapter.name === name
            return <Button key={chapter.name} size="chapter" aria-label={chapter.name + ' chapter'}
              aria-pressed={selected} onClick={() => go(i + 1)}>
              {chapter.name}
            </Button>
          })}
        </nav>
      </GlyphScreen>
    </div>
    <article ref={chapter} key={name} aria-live="polite" className={`mx-2 mt-1 min-h-0 flex-1 overflow-auto rounded-md bg-(--hardware-steel-recess)
      short-handbook:flex-none short-handbook:touch-grip:mr-(--space-24)
      grid grid-cols-1 grid-rows-[minmax(96px,1fr)_auto] touch-grip:@max-[344px]:grid-rows-[minmax(80px,1fr)_auto] @lg:grid-rows-[minmax(145px,1fr)_auto]`}>
      <div className="relative overflow-hidden grid place-items-center [container-type:size]">
        {film ? <>
          <img aria-hidden="true" alt="" src={highway} className="absolute inset-0 size-full object-cover scale-125 blur-xl brightness-50" />
          <video className="relative w-[min(100cqw,calc(100cqh*112/61))] aspect-[112/61] shadow-xl" ref={video} playsInline muted loop
          disablePictureInPicture src={new URL(`./${film}.mp4`, import.meta.url).href} aria-label={name + ' laptop walkthrough'} />
        </> :
          <>
            <img src={art} className="absolute inset-0 size-full object-cover object-[center_58%]" alt="Outdoor cinema by the water" />
            <div className="absolute inset-0 bg-linear-to-r from-(--hardware-ink)/70 via-transparent to-transparent" />
            <div className="absolute top-[14%] left-[5%] origin-top-left @lg:scale-150"><BrandMark /></div>
          </>}
      </div>
      <header className="bg-(--hardware-steel-recess) text-(--text-on-artwork) px-3 py-3 @lg:px-7 @lg:py-5 [font-family:system-ui,sans-serif]">
        <div className="grid">
          {pages.map(page => (
            <div key={page.name} className="col-start-1 row-start-1 aria-hidden:invisible" aria-hidden={page.name !== name}>
              <h1 className="text-lg @lg:text-2xl leading-tight font-semibold tracking-tight">{page.title}</h1>
              <p className="mt-1 text-sm @lg:text-base leading-tight @lg:leading-snug text-pretty opacity-80">{page.description}</p>
            </div>
          ))}
        </div>
      </header>
    </article>
    <footer className="window-footer flex flex-wrap items-center gap-1 p-2 short-handbook:touch-grip:pr-(--window-titlebar-touch) short-handbook:pointer-fine:pr-3">
      <AnalogButton label="Previous page" light="amber" disabled={!index} onClick={() => go(index - 1)}><AltArrowLeftIcon size={20} /></AnalogButton>
      <GlyphScreen size="counter" density="fine"><GlyphText>{number(index + 1) + '/' + number(pages.length)}</GlyphText></GlyphScreen>
      <AnalogButton label={index === pages.length - 1 ? 'First page' : 'Next page'} light="amber" onClick={() => go((index + 1) % pages.length)}><AltArrowRightIcon size={20} /></AnalogButton>
      <div className="ml-auto">
        {href ? <TicketLink compact newTab href={href}>Buy me a coffee</TicketLink> :
          <TicketAction compact onClick={() => app ? launch(app) : go(1)}>
            {app ? 'Open ' + name : 'Start tour'}
          </TicketAction>}
      </div>
    </footer>
  </div>
}
