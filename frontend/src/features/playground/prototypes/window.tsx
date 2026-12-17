import { useState } from 'react'
import { Button } from '../../../components/ui/button'
import { Window, WindowContent, WindowHeader } from '../../../components/ui/window'

export const title = 'Window'
export function Preview() {
  const [state, setState] = useState<'open' | 'minimized' | 'closed'>('open')
  const [maximized, setMaximized] = useState(false)
  return <section aria-label="Window prototype" className="window-specimen relative isolate grid h-[clamp(260px,55dvh,480px)] min-w-0 place-items-center overflow-hidden [background:var(--raised)]">
    {state !== 'closed' && <Window title="Notes" active hidden={state === 'minimized'} maximized={maximized}
      onFocus={() => {}} onClose={() => { setState('closed'); setMaximized(false) }}
      onMinimize={() => setState('minimized')} onMaximize={() => setMaximized(value => !value)}>
      <WindowHeader><h2>Resizing a window</h2></WindowHeader>
      <WindowContent><p className="text-sm">Drag an edge or corner to resize. Focus the corner and use the arrow keys for precise adjustments.</p></WindowContent>
    </Window>}
    {state !== 'open' && <Button onClick={() => setState('open')}>{state === 'closed' ? 'Open Notes' : 'Restore Notes'}</Button>}
  </section>
}
