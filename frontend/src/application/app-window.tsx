import { aqua } from './lounge/aqua/styles'
import { flushSync } from 'react-dom'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { InfoCircleIcon } from '@solar-icons/react/linear'
import { Window, WindowAction, WindowDetails } from '../components/ui/window'
import type { useWindowStack, AppWindow as WindowEntry } from '../features/desktop/windows'
import type { DockApp } from './desktop-dock'
import { Sidedesert } from './sidedesert'

export const previewStage = 'preview-stage relative isolate overflow-hidden'

export const radio = { maker: 'Meridian Acoustics', title: 'Mount April', caption: 'Station 03' }

const Receiver = import.meta.env.VITE_RADIO_BASE_URL
  ? lazy(() => import('./radio/radio').then(({ Radio }) => ({ default: Radio })))
  : null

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

export function AppWindow({ entry, stack, layer, lounge, powered, region }: { powered: boolean; region: number; lounge: ReactNode; entry: WindowEntry<DockApp>; stack: Stack; layer: number }) {
  const { id, minimized, maximized } = entry
  const [info, setInfo] = useState(false)
  const shared = {
    title: id, active: stack.active === id, hidden: minimized, maximized, zIndex: layer, onFocus: () => stack.open(id),
  }
  const maximize = () => stack.maximize(id)
  if (id === 'Lounge') return <Window {...shared} variant="standard" className={aqua.aquaWindow}
    onDragRestore={() => flushSync(maximize)} onMaximize={event => toggleLoungeZoom(event.currentTarget, maximize)}>
    {lounge}
  </Window>
  const isRadio = id === 'Radio'
  return <Window {...shared} variant={isRadio ? 'hibari' : 'sidedesert'} size={isRadio && Receiver ? 'receiver' : undefined} onMaximize={maximize}
    onClose={() => stack.close(id)} onMinimize={() => stack.minimize(id)}
    actions={isRadio && <WindowAction label={'About ' + id} pressed={info} onClick={() => setInfo(!info)}>
      <InfoCircleIcon size={16} />
    </WindowAction>}>
    {isRadio && Receiver && powered && (
      <div hidden={info} className="min-h-0 flex-1 overflow-auto [container-type:size]">
        <div className="grid min-h-full place-items-center">
          <Suspense fallback={null}>
            <Receiver key={region} region={region} active={shared.active && !minimized && !info} />
          </Suspense>
        </div>
      </div>
    )}
    {isRadio ? (!Receiver || info) && <WindowDetails heading={info ? radio.maker : radio.title} caption={info ? id : radio.caption} />
      : <Sidedesert active={shared.active} />}
  </Window>
}
