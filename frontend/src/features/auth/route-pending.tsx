import { GlyphParagraph } from '../../components/ui/glyph-text'
import { Feedback } from '../../components/ui/feedback'
import { TicketLink } from '../../components/ui/ticket-button'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { GuestFrame, GuestWindow } from './login-frame'

export function RoutePending({ label, retryHref }: { label: string; retryHref?: string }) {
  return <GuestFrame>
    <GuestWindow title="SHIBA OS">
      <div className="m-auto grid justify-items-center gap-3">
        <GlyphScreen><Feedback><GlyphParagraph>{label}</GlyphParagraph></Feedback></GlyphScreen>
        {retryHref && <TicketLink href={retryHref}>Retry session</TicketLink>}
      </div>
    </GuestWindow>
  </GuestFrame>
}
