import { Handbook } from '../manual/handbook'
import { Profile } from './lounge/profile'
import type { AccountSource } from './service/account-preview'
import { flushSync } from 'react-dom'
import { lazy, Suspense, type ReactNode } from 'react'
import { Window } from '../components/ui/window'
import type { useWindowStack, AppWindow as WindowEntry } from '../features/desktop/windows'
import type { DockApp } from './desktop-dock'
import { Sidedesert } from './sidedesert'

export const previewStage = 'preview-stage relative isolate overflow-visible'

const Receiver = lazy(() => import('./radio/radio').then(({ Radio }) => ({ default: Radio })))

type Stack = ReturnType<typeof useWindowStack<DockApp>>

function toggleLoungeZoom(handle: HTMLElement, toggle: () => void) {
  const screen = handle.closest<HTMLElement>('.aqua-window')
  if (!screen || matchMedia('(prefers-reduced-motion: reduce)').matches) return toggle()

  const from = screen.getBoundingClientRect()
  const previous = screen.getAnimations().find(animation => animation.id === 'lounge-zoom')
  if (previous) previous.cancel()
  flushSync(toggle)
  const to = screen.getBoundingClientRect()
  if (!to.width || !to.height) return
  const style = getComputedStyle(screen)
  const zoom = screen.animate([
    { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.width / to.width}, ${from.height / to.height})` },
    { transform: 'none' },
  ], {
    id: 'lounge-zoom',
    duration: parseFloat(style.getPropertyValue('--duration-picker')),
    easing: style.getPropertyValue('--ease-control').trim(),
  })
  screen.dataset.zooming = ''
  const done = () => {
    if (!screen.getAnimations().some(animation => animation.id === 'lounge-zoom')) delete screen.dataset.zooming
  }
  zoom.onfinish = zoom.oncancel = done
}

export function AppWindow({ entry, stack, layer, lounge, account, guest, onCloseLounge, powered, region, preparing }: {
  account?: AccountSource; guest: boolean; onCloseLounge?: () => void; powered: boolean; region: number; lounge: ReactNode
  entry: WindowEntry<DockApp>; stack: Stack; layer: number; preparing: boolean
}) {
  const { id, minimized, maximized } = entry
  const shared = {
    title: id, active: stack.active === id, hidden: minimized, maximized, zIndex: layer, onFocus: () => stack.open(id),
  }
  const maximize = () => stack.maximize(id)
  if (id === 'Handbook') return <Window {...shared} variant="hibari" onMaximize={maximize}
    onMinimize={() => stack.minimize(id)} onClose={() => stack.close(id)}>
    <Handbook active={shared.active} hidden={minimized} launch={app => { stack.minimize(id); stack.open(app) }} />
  </Window>
  if (id === 'Lounge') return <Window {...shared} variant="lounge" inert={preparing} actions={account && <Profile account={account} />}
    onClose={() => { if (onCloseLounge) onCloseLounge(); stack.close(id) }} onMinimize={() => stack.minimize(id)}
    onDragRestore={() => flushSync(maximize)} onMaximize={event => toggleLoungeZoom(event.currentTarget, maximize)}>
    {lounge}
  </Window>
  if (id === 'Radio') return powered && (
    <div data-app={id} hidden={minimized} style={{ zIndex: layer }}
      className="absolute inset-(--space-16) grid place-items-center pointer-events-none [container-type:size] [&[hidden]]:hidden"
      onFocusCapture={shared.onFocus} onPointerDownCapture={shared.onFocus}>
      <Suspense fallback={null}>
        <Receiver key={region} region={region} guest={guest} active={shared.active && !minimized} onClose={() => stack.close(id)} />
      </Suspense>
    </div>
  )
  return <Window {...shared} variant="sidedesert" onMaximize={maximize}
    onClose={() => stack.close(id)} onMinimize={() => stack.minimize(id)}>
    <Sidedesert active={shared.active} />
  </Window>
}
