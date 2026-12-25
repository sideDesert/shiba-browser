import { useEffect, useState, type ReactNode } from 'react'
import { GalleryIcon, HomeIcon, MonitorIcon, PlayIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'
import { TicketAction, TicketLink } from '../../components/ui/ticket-button'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { GlyphText } from '../../components/ui/glyph-text'
import { BrandMark } from '../desktop/brand-mark'
import { ScreenTitle } from '../welcome/screen-title'
import highway from '../../application/pacific-highway.webp'
import evening from '../../application/after-hours.webp'
import water from '../../application/high-water.webp'

const wallpapers = [highway, evening, water]
const wrap = 'mx-auto w-full max-w-6xl px-3 sm:px-6 lg:px-10'
export const heading = 'text-balance text-2xl font-bold leading-tight tracking-tight sm:text-3xl lg:text-4xl'

export function GuestFrame({ children }: { children: ReactNode }) {
  const [wallpaper, setWallpaper] = useState(0)
  useEffect(() => {
    try {
      const saved = Number(sessionStorage.getItem('guest-wallpaper'))
      if (wallpapers[saved]) setWallpaper(saved)
    } catch { /* Storage may be unavailable in private browsing. */ }
  }, [])
  function changeWallpaper() {
    const next = (wallpaper + 1) % wallpapers.length
    setWallpaper(next)
    try { sessionStorage.setItem('guest-wallpaper', String(next)) } catch { /* Keep the in-memory choice. */ }
  }
  return <div className="welcome grid h-svh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-cover bg-center text-(--text-on-artwork)"
    style={{ backgroundImage: 'url(' + wallpapers[wallpaper] + ')' }}>
    <header className="action-bar-base">
      <nav aria-label="Main" className={wrap + ' flex items-center gap-1 py-2 sm:gap-3 sm:py-3'}>
        <span className="mr-auto"><Button variant="unstyled" size="hardware" aria-label="Shiba home" render={<a href="/welcome" />}><BrandMark wordmarkOnly /></Button></span>
        <div className="absolute left-1/2 hidden w-1/3 -translate-x-1/2 md:block">
          <GlyphScreen size="compact" density="fine"><span className="text-center"><GlyphText>SHIBA OS / GUEST</GlyphText></span></GlyphScreen>
        </div>
        <TicketLink compact href="/welcome#privacy" newTab>Privacy</TicketLink>
        <TicketLink compact href="#google-sign-in">Open Shiba</TicketLink>
      </nav>
    </header>
    <div className={wrap + ' grid h-full max-h-[45rem] min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] gap-3 self-center py-3 sm:gap-4 sm:py-5'}>
      {children}
      <nav aria-label="Guest desktop" className="grid grid-cols-2 gap-2 sm:flex sm:justify-center">
        <TicketLink compact href="/welcome"><HomeIcon size={16} />Home</TicketLink>
        <TicketLink compact href="/welcome#tour"><PlayIcon size={16} />YouTube demo</TicketLink>
        <TicketLink compact href="/welcome#desktop"><MonitorIcon size={16} />Shiba OS</TicketLink>
        <TicketAction compact onClick={changeWallpaper}><GalleryIcon size={16} />Wallpaper</TicketAction>
      </nav>
    </div>
  </div>
}

export function GuestWindow({ title, children }: { title: string; children: ReactNode }) {
  return <div className="welcome-screen guest-window grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
    <ScreenTitle>{title}</ScreenTitle>
    <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] overflow-y-auto overscroll-contain has-[.login-panel]:overscroll-none">
      {children}
    </div>
  </div>
}
