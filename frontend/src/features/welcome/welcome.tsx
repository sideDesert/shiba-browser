import { useState } from 'react'
import { AltArrowLeftIcon, AltArrowRightIcon, ArrowRightIcon, PlayIcon } from '@solar-icons/react/linear'
import { TicketLink } from '../../components/ui/ticket-button'
import { AnalogButton } from '../../components/ui/analog-button'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { GlyphText } from '../../components/ui/glyph-text'
import { Screw } from '../desktop/screw'
import { BrandMark } from '../desktop/brand-mark'
import { ScreeningDemo } from './screening-demo'
import dateNight from './date-night.webp'
import friends from './friends.webp'
import desktop from './desktop.webp'
import lounge from './lounge.webp'
import settings from './settings.jpg'
import evening from '../../application/after-hours.webp'

const wrap = 'mx-auto w-full max-w-7xl px-5 sm:px-10 lg:px-14'
const title = 'text-balance text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl'
const prose = 'mt-5 max-w-lg text-pretty text-lg leading-relaxed'
const screen = 'welcome-screen demo-deck shiba-faceplate overflow-hidden text-(--text-on-artwork)'

function Enter() {
  return <TicketLink href="/login">
    Open Shiba <ArrowRightIcon size={20} aria-hidden="true" />
  </TicketLink>
}

const views = [
  { label: 'DESKTOP', image: desktop, alt: 'A car on a red desert road behind the Shiba app dock' },
  { label: 'LOUNGE', image: lounge, alt: 'Film Club deciding what to watch in Lounge, with room members and chat' },
  { label: 'SETTINGS', image: settings, alt: 'The amber display and wallpaper dial in Shiba Settings' },
]

function DesktopPreview() {
  const [index, setIndex] = useState(0)
  const view = views[index]
  function change(step: number) {
    setIndex(current => (current + step + views.length) % views.length)
  }
  return <figure className={screen} aria-label="Shiba OS screenshots">
    <img className="aspect-[1.6] w-full object-contain bg-(--screen-bezel)" src={view.image} alt={view.alt} loading="lazy" />
    <figcaption className="flex items-center gap-2 p-3">
      <Screw rotation={-15} />
      <AnalogButton label="Previous screenshot" light="amber" onClick={() => change(-1)}><AltArrowLeftIcon size={20} /></AnalogButton>
      <div className="min-w-0 flex-1 text-center" aria-live="polite" aria-atomic="true">
        <GlyphScreen size="compact" density="fine"><span><GlyphText>{view.label + '  ' + (index + 1) + '/' + views.length}</GlyphText></span></GlyphScreen>
      </div>
      <AnalogButton label="Next screenshot" light="amber" onClick={() => change(1)}><AltArrowRightIcon size={20} /></AnalogButton>
      <Screw rotation={27} />
    </figcaption>
  </figure>
}

function Navigation() {
  return <header className="action-bar-base text-(--text-on-artwork)">
    <nav aria-label="Main" className={wrap + ' flex items-center gap-1 py-3 sm:gap-3'}>
      <span className="mr-auto"><BrandMark wordmarkOnly /></span>
      <div className="absolute left-1/2 hidden w-1/3 -translate-x-1/2 lg:block">
        <GlyphScreen size="compact" density="fine"><span className="text-center"><GlyphText>SHIBA  /  BELLWEATHER</GlyphText></span></GlyphScreen>
      </div>
      <div className="hidden sm:block"><TicketLink compact href="#desktop">Shiba OS</TicketLink></div>
      <TicketLink compact href="#privacy">Privacy</TicketLink>
      <TicketLink compact href="/login">Sign in</TicketLink>
    </nav>
  </header>
}

function Privacy() {
  return <section id="privacy" className="demo-deck shiba-faceplate text-(--text-on-artwork)">
    <div className={wrap + ' grid gap-8 py-14 md:grid-cols-[.85fr_1.15fr] lg:gap-20 lg:py-20'}>
      <div>
        <h2 className={title}>Before you share the link</h2>
        <p className="mt-5 max-w-md text-lg leading-relaxed text-(--hardware-ivory)">The browser you share runs in the cloud. Your own tabs and notifications stay on your device unless you share your screen.</p>
      </div>
      <dl className="grid gap-6 leading-relaxed">
        <div>
          <dt className="text-xl font-bold">Who can watch?</dt>
          <dd className="mt-1">Anyone with the invite link can join the room. Everyone in the screening sees and hears the whole cloud browser. Stop the screening before entering personal details.</dd>
        </div>
        <div>
          <dt className="text-xl font-bold">What does Shiba save?</dt>
          <dd className="mt-1">Your Google profile and email, room memberships, messages, and shared images. The cloud browser can keep cookies, history, and signed-in accounts between screenings.</dd>
        </div>
        <div>
          <dt className="text-xl font-bold">Can I clear it?</dt>
          <dd className="mt-1">In <strong>Settings → Account → Manage data</strong>, you can reset the cloud browser or delete your account. Resetting the browser keeps your chats.</dd>
        </div>
      </dl>
    </div>
  </section>
}

export function Welcome() {
  return <div className="welcome bg-(--tomoshibi-key-light) text-(--hardware-steel-recess)">
    <Navigation />
    <section className="welcome-hero">
      <div className={wrap + ' grid items-center gap-7 py-7 sm:py-12 lg:grid-cols-[.9fr_1.1fr] lg:gap-12 lg:py-20'}>
        <img src={dateNight} alt="A couple sharing a movie over popcorn, at sunset in one city and after dark in the other"
          width="1536" height="1024" fetchPriority="high" className="welcome-screen w-full lg:col-start-2 lg:row-start-1" />
        <div className="pb-3 lg:col-start-1 lg:row-start-1 lg:pb-0">
          <h1 className="text-3xl font-bold leading-[1.03] tracking-tight min-[370px]:text-4xl sm:text-5xl xl:text-6xl">Imagine a <span className="block sm:inline lg:block">watch party</span> <span className="block">that doesn’t suck.</span></h1>
          <p className={prose}>Host a watch party from your phone or iPad. Shiba gives everyone on the video call the same browser in the cloud, so when you hit play, everyone’s watching. You can leave the laptop at home.</p>
          <div className="mt-7 grid gap-2 min-[370px]:flex min-[370px]:flex-wrap">
            <Enter />
            <TicketLink href="#tour"><PlayIcon size={18} aria-hidden="true" />Watch demo</TicketLink>
          </div>
        </div>
      </div>
    </section>
    <section id="tour" className="bg-(--hardware-graphite-face) text-(--text-on-artwork)">
      <div className={wrap + ' grid items-center gap-9 py-12 lg:grid-cols-[1.45fr_1fr] lg:gap-14 lg:py-20'}>
        <div className="min-w-0">
          <ScreeningDemo />
          <p className="mt-4 text-center text-sm text-balance">Recorded in Shiba’s cloud browser. The call and iPad view are simulated.</p>
        </div>
        <div>
          <h2 className={title}>Yes, you can drive the whole thing from an iPad.</h2>
          <p className={prose}>Ever sent your partner a movie link only to find out the watch party extension needs a laptop?</p>
          <p className={prose}>Shiba gives you a full desktop browser. Type in FMHY.net, sign in to PStream or open YouTube. As the host, you can search, go full screen and scrub back ten seconds with your thumb.</p>
          <p className="mt-5 text-sm leading-relaxed text-(--hardware-ivory)">Some sites block cloud playback. Sign in before you invite anyone, since the room can see the browser.</p>
        </div>
      </div>
    </section>
    <section className="welcome-hero">
      <div className={wrap + ' grid items-center gap-8 py-12 md:grid-cols-2 lg:gap-20 lg:py-20'}>
        <img src={friends} width="1254" height="1254" loading="lazy" className="welcome-screen w-full md:col-start-2 md:row-start-1"
          alt="Four friends reacting to the same scene from four different apartments" />
        <div className="md:col-start-1 md:row-start-1">
          <h2 className={title}>Try getting 16 people to press play at the same time.</h2>
          <p className={prose}>You can have all 16 on one video call in Lounge. Only one person has to find the movie. Everyone else joins with a link and gets the picture and sound straight from Shiba.</p>
          <p className={prose}>If somebody comes in half an hour late, they’re already on the right scene.</p>
          <div className="mt-7 flex"><Enter /></div>
        </div>
      </div>
    </section>
    <section id="desktop" className="bg-(--hardware-ivory)">
      <div className={wrap + ' grid items-center gap-9 py-12 lg:grid-cols-[1.4fr_1fr] lg:gap-14 lg:py-20'}>
        <DesktopPreview />
        <div>
          <h2 className={title}>We got a little carried away.</h2>
          <p className={prose}>Somewhere along the way we built Shiba OS, a whole little world around your watch party. It comes from a place called Bellweather, where apparently every computer still needs a radio and a dial for changing the wallpaper.</p>
          <p className={prose}>Even the screws turn. Hold one down next to the arrows.</p>
        </div>
      </div>
    </section>
    <Privacy />
    <section className="welcome-closing bg-cover bg-center px-5 py-20 text-center text-(--text-on-artwork) sm:py-28"
      style={{ backgroundImage: 'url(' + evening + ')' }}>
      <h2 className={title}>“Can we watch it together?”</h2>
      <p className="mt-4 text-lg">Sign in with Google and send your partner a room link from Lounge.</p>
      <div className="mt-6 flex justify-center"><Enter /></div>
    </section>
    <footer className={wrap + ' flex flex-wrap items-center justify-between gap-4 py-7'}>
      <p className="text-sm">Shiba was inspired by the Neko browser.</p>
      <div className="flex flex-wrap gap-2">
        <TicketLink compact href="https://github.com/sideDesert/shiba-browser" newTab>Shiba on GitHub</TicketLink>
        <TicketLink compact href="https://github.com/m1k1o/neko" newTab>Neko on GitHub</TicketLink>
      </div>
    </footer>
  </div>
}
