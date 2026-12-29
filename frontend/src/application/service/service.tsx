import { HandbookIcon } from '../../manual/launcher'
import { ChatActivity } from '../../features/rooms/chat/room-chat'
import { GlyphText } from '../../components/ui/glyph-text'
import { Skylark } from '../../components/ui/hibari-logo'
import { FactoryMark } from '../../features/desktop/factory-mark'

import { watchConsoleViewport, watchDockPosition } from './console-size'
import { svRoom } from './service-classes'
import { useCarriage } from './carriage'
import { warmReturn } from './shutter-motor'
import { startTransition, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { HardwareVolume, soundEnabled } from '../../shared/audio/use-sound'
import chime from '../hibari.wav'
import { ActionBar, type DisplayStatus, type Notifications } from '../../features/desktop/action-bar'
import { useWindowStack } from '../../features/desktop/windows'
import { DesktopDock, type DockApp } from '../desktop-dock'
import { moveBetweenControls } from './settings-keys'
import type { AccountSource } from './account-preview'
import { useSettings } from './use-settings'
import { previewStage, AppWindow } from '../app-window'
import { preloadPanel, Rig } from './rig'

export type LoungeProps = Notifications & {
  lounge: ReactNode
  loungeDock?: ReactNode
  floatingScreening?: ReactNode
  onLoungeVisible?: (visible: boolean) => void
  onCloseLounge?: () => void
  appStatus?: Partial<Record<DockApp, DisplayStatus>>
}

export function Console({ initialApp, lounge, loungeDock, floatingScreening, appStatus, account, onLoungeVisible, onCloseLounge,
  initiallyPowered = false, guest = false, greet = false, ...notifications }: LoungeProps & {
  initiallyPowered?: boolean
  initialApp?: DockApp
  guest?: boolean
  greet?: boolean
  account?: AccountSource
}) {
  const { openLounge } = notifications
  const stack = useWindowStack<DockApp>(initialApp ? [initialApp] : openLounge ? ['Lounge'] : [])
  const state = useSettings(account, guest ? 'shiba.desktop.' : undefined, guest)
  const { value, wallpaper } = state.settings
  const brightness = value('brightness')
  const saturation = value('saturation')
  const factory = value('icon style') === 'Factory'
  const [mounted, setMounted] = useState(false)
  const requested = stack.active === 'Settings'
  const active = stack.active
  const [region, setRegion] = useState(0)
  const statuses = {
    Handbook: { text: "Owner's guide" },
    Radio: { text: 'Meridian Acoustics' },
    Settings: { text: state.tabLabel },
    Sidedesert: { text: 'Terminal' },
    Lounge: undefined,
    ...appStatus,
  }
  const ignition = useRef<HTMLAudioElement>(null)
  const [powerMode, setPowerMode] = useState<'off' | 'on' | 'startup' | 'greeting'>(initiallyPowered ? 'on' : 'off')
  useEffect(() => { if (greet) setPowerMode('greeting') }, [greet])
  const greeting = powerMode === 'greeting'
  const power = powerMode !== 'off'
  const boot = powerMode === 'startup'
  const [volume, setVolume] = useState(65)
  const { shutter, phosphorCanvas, open, moving, settledOpen, closing, rackPowered } = useCarriage(requested, mounted, power, volume)
  const [warm, setWarm] = useState<typeof stack.windows>()
  const idle = power && !boot && !moving && !stack.windows.length
  useEffect(() => {
    if (!idle) return
    const phone = matchMedia('(pointer: coarse) and (max-width: 535px)')
    let timer: number | undefined
    let ticket: number | undefined
    const prepare = () => startTransition(() => setWarm(phone.matches ? stack.windows : undefined))
    const cancel = () => {
      clearTimeout(timer)
      if (ticket !== undefined) cancelIdleCallback(ticket)
    }
    const schedule = () => {
      cancel()
      if (!phone.matches) return prepare()
      if (!document.hidden) timer = window.setTimeout(() => {
        if (typeof requestIdleCallback === 'function') ticket = requestIdleCallback(prepare)
        else prepare()
      }, 350)
    }
    schedule()
    phone.addEventListener('change', schedule)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      cancel()
      phone.removeEventListener('change', schedule)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [idle, stack.windows])
  const preparing = idle && warm === stack.windows
  const behindSettings = requested && stack.windows.filter(entry => entry.id !== 'Settings' && !entry.minimized).pop()
  const preparedLounge = preparing || (behindSettings && behindSettings.id === 'Lounge') ? statuses.Lounge : undefined
  const windows = preparing ? [{ id: 'Lounge' as const, minimized: false, maximized: false }] : stack.windows
  const root = useRef<HTMLElement>(null)
  const bay = useRef<HTMLDivElement>(null)

  function focusConsole() {
    if (root.current) root.current.focus({ preventScroll: true })
  }
  const closeSettings = () => {
    if (bay.current && bay.current.contains(document.activeElement)) focusConsole()
    stack.close('Settings')
  }
  const cancelSettings = useEffectEvent(closeSettings)
  useEffect(() => {
    if (mounted) return
    if (requested) preloadPanel()
    startTransition(() => setMounted(requested))
  }, [requested, mounted])

  useEffect(() => {
    const room = root.current
    if (!room) return
    const visibility = () => room.toggleAttribute('data-page-hidden', document.hidden)
    visibility()
    document.addEventListener('visibilitychange', visibility)
    const unwatch = window.visualViewport && watchConsoleViewport(room, window.visualViewport)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      if (unwatch) unwatch()
    }
  }, [])
  useEffect(() => {
    if (open) warmReturn()
  }, [open])
  const focusedSide = useRef<boolean | undefined>(open)
  const showLounge = useEffectEvent(() => {
    closeSettings()
    stack.open('Lounge')
  })
  useEffect(() => {
    if (openLounge) showLounge()
  }, [openLounge])
  const dockPosition = value('position')
  const adaptDock = power && (active === 'Radio' || active === 'Lounge') && dockPosition === 'Bottom' && value('auto-hide') !== 'On'
  const visible = power && !moving && active === 'Lounge'
  useLayoutEffect(() => {
    const front = shutter.current && shutter.current.querySelector<HTMLElement>('.sv-front')
    if (front && adaptDock) return watchDockPosition(front)
  }, [active, adaptDock, power, shutter])
  useEffect(() => { if (onLoungeVisible) onLoungeVisible(visible) }, [onLoungeVisible, visible])
  function playChime() {
    const player = ignition.current
    if (player && soundEnabled('all') && soundEnabled('startup')) void player.play().catch(() => {})
  }

  useEffect(() => {
    if (focusedSide.current === open) return
    focusedSide.current = undefined
    if (moving || (shutter.current && shutter.current.getAnimations().length)) return
    focusedSide.current = open
    const target = root.current && root.current.querySelector<HTMLElement>(
      open ? '[aria-label="Settings dial"]' : '.desktop-dock [aria-label="Settings"]')
    if (target) target.focus({ preventScroll: true })
  }, [open, moving])

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (!open && power && !moving && event.target === document.body && event.key.startsWith('Arrow')) {
        event.preventDefault()
        const first = root.current && root.current.querySelector<HTMLElement>('.desktop-dock button')
        if (first) first.focus()
      }
      if (requested && power && event.key === 'Escape' && !event.defaultPrevented &&
          root.current && !root.current.querySelector('.action-bar [aria-expanded="true"]')) cancelSettings()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [requested, power, moving])

  return (
    <div data-finish="Tape deck" data-send="blue" style={{ display: 'contents' }}>
      <main
        onKeyDown={moveBetweenControls}
        className={`${svRoom} hibari-console hibari-startup`}
        ref={root}
        tabIndex={-1}
        data-open={open}
        data-closing={closing || undefined}
        data-moving={moving || undefined}
      >
        <audio ref={ignition} src={chime} preload={powerMode === 'on' ? 'none' : 'auto'} />
        <div className="sv-fixed service-toolbar pointer-fine:transform-gpu relative z-1">
          <ActionBar {...notifications} onLogout={account && account.logout} title={active ?? 'SHIBA II'} status={active && statuses[active]}
            preparedLounge={preparedLounge} onRegionChange={setRegion}
            value={value} volume={volume} onVolumeChange={setVolume} powered={power}
            onPowerChange={(next) => {
              if (!next && onCloseLounge) onCloseLounge()
              setPowerMode(next ? 'startup' : 'off')
              const player = ignition.current
              if (!player) return
              player.pause()
              player.currentTime = 0
              player.volume = volume / 100
            }}
          />
        </div>
        <div className="sv-stage relative overflow-clip isolate" hidden={!power}>
          <div ref={bay} className="sv-back service-bay transform-gpu isolate absolute inset-0 overflow-auto flex"
            aria-hidden={!settledOpen} inert={!settledOpen} hidden={!mounted || (!requested && !moving)}
            onFocusCapture={event => {
              if (settledOpen) return
              event.stopPropagation()
              focusConsole()
            }}
            onKeyDownCapture={event => {
              if (settledOpen) return
              event.preventDefault()
              event.stopPropagation()
            }}>
            <HardwareVolume.Provider value={power && settledOpen ? volume : 0}>
              {mounted && <Rig state={state} active={rackPowered && power} powered={power} moving={moving} onReturn={closeSettings} />}
            </HardwareVolume.Provider>
          </div>
          <div aria-hidden="true" className="sv-shade pointer-events-none absolute inset-0 bg-(--dark) opacity-0 will-change-[opacity]" />
          <div className="sv-shutter absolute inset-0 overflow-clip bg-(--dark) [transform:translateX(0)]" ref={shutter} inert={open || moving}>
            <div inert={greeting}
              className={`sv-front service-desktop absolute inset-0 isolate flex flex-col justify-end bg-ink overflow-auto ${boot ? 'hibari-desktop motion-safe:animate-[hibari-reception_calc(2_*_var(--beat))_var(--ease-control)_var(--desktop-start)_both]' : ''}`}
              data-drag-surface=""
              data-adaptive={adaptDock || undefined}
              data-position={adaptDock ? undefined : dockPosition}
              data-size={value('size')}
              data-hide={value('auto-hide') === 'On' || undefined}
              data-icons={value('icon style')}
              data-shadows={value('shadows')}
              data-title={value('title bar style')}
              style={{ '--glass-amount': value('transparency') } as CSSProperties}
            >
              {power && (
                <>
                  {preparing && <div className="absolute inset-0 -z-1 bg-ink" />}
                  <div
                    className="sv-paper absolute inset-0 [background:center/cover] -z-1"
                    style={{
                      backgroundImage: `url("${wallpaper.image}")`,
                      backgroundSize: wallpaper.fit ? 'contain' : 'cover',
                      backgroundRepeat: 'no-repeat',
                      filter: brightness === '100%' && saturation === '100%' ? undefined : `brightness(${brightness}) saturate(${saturation})`,
                    }}
                  />
                  <HardwareVolume.Provider value={volume}>
                    <div inert={preparing} aria-hidden={preparing || undefined}
                      className={`sv-workspace z-2 flex flex-1 min-w-0 min-h-0 pointer-coarse:transform-gpu
                        [&[inert]]:-z-2 [&[inert]_.aq-display_*]:[animation-play-state:paused]
                        [@media(max-width:600px)_and_(orientation:portrait)]:has-[.camera-dock]:flex-col`}>
                      <div className={previewStage}>
                        <HandbookIcon open={() => stack.open('Handbook')} />
                        <ChatActivity.Provider value={preparing ? 'preparing' : visible ? 'live' : 'background'}>
                          {windows.map((entry, index) => entry.id !== 'Settings' &&
                            <AppWindow account={account} onCloseLounge={onCloseLounge} region={region} powered={power} lounge={lounge} key={entry.id} entry={entry} layer={index + 1} stack={stack} />)}
                        </ChatActivity.Provider>
                      </div>
                      {stack.windows.some(entry => entry.id === 'Lounge' && !entry.minimized) && loungeDock}
                    </div>
                    <DesktopDock stack={stack} factory={factory} />
                  </HardwareVolume.Provider>
                </>
              )}
            </div>
            {(boot || greeting) && <div onAnimationEnd={event => {
              if (greeting && event.animationName === 'hibari-extinguish') setPowerMode('on')
            }} className={`
              ${greeting ? '[--lift-start:var(--duration-picker)] [--title-start:var(--beat)] [--chime-start:calc(2_*_var(--beat))] [--desktop-start:calc(4_*_var(--beat))]' : ''}
              hibari-ignition absolute inset-0 grid place-content-center justify-items-center gap-(--space-32)
              text-(--screen-phosphor)
            `}>
              <div className="hibari-wings [&_svg]:block [&_svg]:fill-current motion-reduce:animate-none"><Skylark /></div>
              <div className="hibari-model [transform:scale(2)] animate-[hibari-spread_var(--beat)_steps(12)_var(--title-start)_both] motion-reduce:[animation:hibari-light_0s_linear_var(--title-start)_backwards]"><GlyphText emphasis="peak">SHIBA II</GlyphText></div>
              <div className={`
                hibari-origin animate-[hibari-light_var(--duration-picker)_linear_var(--chime-start)_both] motion-reduce:[animation:hibari-light_0s_linear_var(--title-start)_backwards]
                motion-reduce:[animation-delay:var(--chime-start)]
              `} onAnimationStart={greeting ? undefined : playChime}><FactoryMark /></div>
            </div>}
            <div aria-hidden="true" className="sv-raster [background:repeating-linear-gradient(transparent_0_2px,var(--dark)_2px_3px)] absolute inset-0 m-auto pointer-events-none opacity-0" />
            <div aria-hidden="true" hidden={!moving} className="sv-bloom max-h-full [backdrop-filter:blur(9px)_contrast(2.5)_brightness(.78)] absolute inset-0 m-auto pointer-events-none opacity-0 mix-blend-screen" />
            <canvas ref={phosphorCanvas} aria-hidden="true" className="sv-phosphor absolute inset-0 m-auto pointer-events-none opacity-100 w-full h-[160px]" />
          </div>
          <div className="sv-sparks [&>canvas]:size-full text-(--hardware-brass-highlight) absolute inset-0 pointer-events-none size-full" aria-hidden="true" />
        </div>
        {power && floatingScreening}
      </main>
    </div>
  )
}
