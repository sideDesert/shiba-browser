import { useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Window } from '../../../shared/ui/window'

export const title = 'Window'
export function Preview() {
  const [state, setState] = useState<'open' | 'minimized' | 'closed'>('open')
  const [maximized, setMaximized] = useState(false)
  return <section aria-label="Window prototype" className="window-specimen relative isolate grid h-[clamp(260px,55dvh,480px)] min-w-0 place-items-center overflow-hidden [background:var(--raised)]">
    {state !== 'closed' && <Window title="Notes" active hidden={state === 'minimized'} maximized={maximized}
      onFocus={() => {}} onClose={() => { setState('closed'); setMaximized(false) }}
      onMinimize={() => setState('minimized')} onMaximize={() => setMaximized(value => !value)}>
      <p className="p-4 text-sm">Drag an edge or corner to resize. Focus the corner and use the arrow keys for precise adjustments.</p>
    </Window>}
    {state !== 'open' && <Button className="shiba-button" onClick={() => setState('open')}>{state === 'closed' ? 'Open Notes' : 'Restore Notes'}</Button>}
  </section>
}
