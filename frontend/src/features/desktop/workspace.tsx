import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import { Button } from '../../components/ui/button'
import { Window } from '../../components/ui/window'
import { apps, appIds, type AppId } from './apps'
import { DesktopShortcuts, TopBar, type DesktopBarProps } from './bars'
import type { Windows } from './windows'
import { Taskbar } from './taskbar'

import './mobile-workspace.css'
import { Appearance, wallpapers, type Wallpaper } from './appearance'

export type WorkspaceBars = {
  Top?: ComponentType<DesktopBarProps>
  Bottom?: ComponentType<DesktopBarProps> | null
}

type Props = WorkspaceBars & {
  windows: Windows
  renderNotifications?: (mobile: boolean) => ReactNode
  openRequests?: () => void
  chatCount?: number
  requestCount?: number
  preview?: boolean
  cinemaTitle?: string
  cinemaActions?: ReactNode
  renderApp: (id: Exclude<AppId, 'settings'>, open: (id: AppId) => void, mobile: boolean) => ReactNode
}

const phoneLayout = '(max-width: 660px), (pointer: coarse) and (max-height: 500px) and (max-width: 960px)'
function subscribeLayout(notify: () => void) {
  const layout = window.matchMedia(phoneLayout)
  layout.addEventListener('change', notify)
  return () => layout.removeEventListener('change', notify)
}

export function Workspace({ renderNotifications, windows, renderApp, chatCount, requestCount, openRequests, preview = false, cinemaTitle, cinemaActions, Top = TopBar, Bottom = Taskbar }: Props) {
  const narrow = useSyncExternalStore(subscribeLayout, () => window.matchMedia(phoneLayout).matches, () => false)
  const mobile = !preview && narrow
  const shell = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    if (preview || !viewport) return
    const element = shell.current
    if (!element) return
    // Some mobile browsers shrink innerHeight along with the visual viewport.
    let restingHeight = window.innerHeight
    let width = window.innerWidth
    const fitKeyboard = () => {
      if (Math.abs(viewport.scale - 1) > 0.01) return
      if (width !== window.innerWidth || !element.querySelector('.room-chat-footer textarea:focus')) {
        restingHeight = window.innerHeight
        width = window.innerWidth
      }
      element.style.setProperty('--visible-height', viewport.height + 'px')
      element.style.setProperty('--visible-top', Math.max(0, viewport.offsetTop) + 'px')
      element.toggleAttribute('data-keyboard', Math.max(restingHeight, window.innerHeight) - viewport.height > 120)
    }
    fitKeyboard()
    viewport.addEventListener('resize', fitKeyboard)
    viewport.addEventListener('scroll', fitKeyboard)
    window.addEventListener('resize', fitKeyboard)
    return () => {
      viewport.removeEventListener('resize', fitKeyboard)
      viewport.removeEventListener('scroll', fitKeyboard)
      window.removeEventListener('resize', fitKeyboard)
    }
  }, [preview])
  const [wallpaper, setWallpaper] = useState<Wallpaper>('hillside')
  useEffect(() => {
    if (preview) return
    try {
      const saved = localStorage.getItem('shiba.wallpaper')
      if (saved && Object.hasOwn(wallpapers, saved)) setWallpaper(saved as Wallpaper)
    } catch {}
  }, [preview])

  function selectWallpaper(key: Wallpaper) {
    setWallpaper(key)
    if (!preview) {
      try { localStorage.setItem('shiba.wallpaper', key) } catch {}
    }
  }

  return <div className="shiba-desktop [--desk-art:var(--wall-hillside)]
        [background:var(--workbench)_var(--desk-art)_center_/_cover] [color:var(--text)]
        [&[data-wallpaper='harbor']]:[--desk-art:var(--wall-harbor)]
        [&[data-wallpaper='rain-garden']]:[--desk-art:var(--wall-rain-garden)]
        [&[data-preview]_.desk-shell]:h-[var(--desk-preview-height,clamp(480px,_calc(100dvh_-_140px),_840px))]
        [@media(max-width:660px)]:[&[data-preview]_.desk-shell]:h-[var(--desk-preview-height,max(510px,calc(100dvh_-_198px)))]" data-mobile={mobile || undefined} data-preview={preview || undefined} data-wallpaper={wallpaper}>
    <div ref={shell} className="desk-shell desk-spatial relative grid grid-rows-[auto_minmax(0,1fr)_auto] min-h-0 h-[100dvh]
        [&_button]:cursor-pointer
        [&_button:disabled]:opacity-50 [&_button:disabled]:cursor-default
        [&_:is(button,a,input):not([data-slot],.window-grip,.desk-lights_button):focus-visible]:[outline:2px_solid_var(--text)]
        [&_:is(button,a,input):not([data-slot],.window-grip,.desk-lights_button):focus-visible]:[outline-offset:2px]
        [&_.desk-window]:pointer-events-auto [&_.desk-window]:absolute [&_.desk-window]:inset-[11%_auto_auto_calc(76px+8%)]
        [&_.desk-window]:w-[min(48%,490px)] [&_.desk-window]:h-[min(81%,388px)]
        [&_.desk-window[data-app='rooms']]:h-[min(85%,590px)]
        [&_.desk-window[data-app='chat']>_.desk-window-body]:[container-type:inline-size]
        [&_.desk-window[data-app='browser']]:top-[4%]
        [&_.desk-window[data-app='browser']]:left-[calc(76px+16%)] [&_.desk-window[data-app='browser']]:w-[min(64%,720px)]
        [&_.desk-window[data-app='browser']]:h-[90%] [&_.desk-window[data-app='chat']]:top-[9%]
        [&_.desk-window[data-app='chat']]:left-[calc(76px+12%)] [&_.desk-window[data-app='chat']]:w-[min(76%-35px,900px)]
        [&_.desk-window[data-app='chat']]:h-[86%] [&_.desk-window[data-app='settings']]:top-[22%]
        [&_.desk-window[data-app='settings']]:left-[34%] [&_.desk-window[data-app='settings']]:h-[min(72%,400px)]
        [&_.desk-window[data-zoom='true']]:inset-0 [&_.desk-window[data-zoom='true']]:w-auto
        [&_.desk-window[data-zoom='true']]:h-auto
        [@media(max-width:660px)]:[&_.desk-window]:inset-[calc(82px+2%)_auto_auto_3%]
        [@media(max-width:660px)]:[&_.desk-window]:w-[85%] [@media(max-width:660px)]:[&_.desk-window]:h-[76%]
        [@media(max-width:660px)]:[&_.desk-window[data-app='rooms']]:h-[min(76%,calc(98%-89px))]
        [@media(max-width:660px)]:[&_.desk-window:is([data-app='chat'],[data-app='browser'],[data-app='settings'])]:top-[calc(82px+2%)]
        [@media(max-width:660px)]:[&_.desk-window:is([data-app='chat'],[data-app='browser'],[data-app='settings'])]:left-[3%]
        [@media(max-width:660px)]:[&_.desk-window:is([data-app='chat'],[data-app='browser'],[data-app='settings'])]:w-[94%]
        [@media(max-width:660px)]:[&_.desk-window:is([data-app='chat'],[data-app='browser'],[data-app='settings'])]:h-[min(90%,calc(98%-89px))]
        [@media(max-width:660px)]:[&_.desk-window[data-zoom='true']]:inset-0
        [@media(max-width:660px)]:[&_.desk-window[data-zoom='true']]:w-auto
        [@media(max-width:660px)]:[&_.desk-window[data-zoom='true']]:h-auto">
      <Top notificationButton={!mobile && renderNotifications?.(false)} windows={windows} requestCount={requestCount} openRequests={openRequests} />
      <div className="desk-main relative isolate grid min-h-0 min-w-0 grid-cols-[76px_minmax(0,1fr)] max-[660px]:grid-cols-1 max-[660px]:grid-rows-[auto_minmax(0,1fr)]">
        <DesktopShortcuts chatCount={chatCount} windows={windows} requestCount={requestCount} />
        <div className="desk-stage pointer-events-none absolute inset-0 overflow-hidden">
          {appIds.map(id => {
            const position = windows.windows.findIndex(item => item.id === id)
            const window = windows.windows[position]
            if (!window) return null
            return <Window key={id} mobile={mobile} appId={id} title={apps[id].name} active={windows.active === id}
              titlebarLabel={id === 'browser' ? cinemaTitle : undefined}
              titlebarActions={id === 'browser' ? cinemaActions : mobile && id === 'rooms' && <>
                {Boolean(requestCount) &&
                  <Button variant="ghost" onClick={openRequests}>{requestCount} friend request{requestCount === 1 ? '' : 's'}</Button>}
                {renderNotifications?.(true)}
              </>}
              maximized={window.maximized} zIndex={position + 1} hidden={window.minimized}
              onFocus={() => windows.open(id)} onClose={() => windows.close(id)}
              onMinimize={() => windows.minimize(id)} onMaximize={() => windows.maximize(id)}>
              {id !== 'settings' ? renderApp(id, windows.open, mobile) : <Appearance mobile={mobile} wallpaper={wallpaper}
                selectWallpaper={selectWallpaper} preview={preview} />}
            </Window>
          })}
        </div>
      </div>
      {Bottom && <Bottom windows={windows} />}
    </div>
  </div>
}
