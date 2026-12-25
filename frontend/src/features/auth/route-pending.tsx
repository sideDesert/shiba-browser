import { Feedback } from '../../components/ui/feedback'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { GuestFrame, GuestWindow } from './login-frame'

export function RoutePending({ label }: { label: string }) {
  return <GuestFrame>
    <GuestWindow title="SHIBA OS">
      <div className="m-auto">
        <GlyphScreen><Feedback>{label}</Feedback></GlyphScreen>
      </div>
    </GuestWindow>
  </GuestFrame>
}
