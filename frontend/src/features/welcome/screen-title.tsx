import { GlyphScreen } from '../../components/ui/glyph-screen'
import { GlyphText } from '../../components/ui/glyph-text'
import { Screw } from '../desktop/screw'

export function ScreenTitle({ children }: { children: string }) {
  return <header className="demo-deck shiba-faceplate flex items-center gap-3 px-3 py-2 sm:gap-4 sm:px-4 sm:py-3">
    <Screw rotation={-15} />
    <div className="min-w-0 flex-1 overflow-hidden text-center" aria-live="polite">
      <GlyphScreen size="compact" density="fine"><GlyphText>{children}</GlyphText></GlyphScreen>
    </div>
    <Screw rotation={24} />
  </header>
}
