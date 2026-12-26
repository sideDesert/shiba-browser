import { ChatEnabled } from '../../features/rooms/chat/room-chat'
import { GlyphText } from '../../components/ui/glyph-text'
import { Skylark } from '../../components/ui/hibari-logo'
import { FactoryMark } from '../../features/desktop/factory-mark'

import { observeSize } from '../../lib/observe-size'
import { svRoom } from './service-classes'
import { useCarriage } from './carriage'
import { startTransition, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { HardwareVolume, soundEnabled } from '../../shared/audio/use-sound'
import chime from '../hibari.wav'
import { ActionBar, type DisplayStatus, type Notifications } from '../../features/desktop/action-bar'
import { useWindowStack } from '../../features/desktop/windows'
import { DesktopDock, type DockApp } from '../desktop-dock'
import { moveBetweenControls } from './settings-keys'
import type { AccountSource } from './account-preview'
import { useSettings } from './use-settings'
import { previewStage, AppWindow, radio } from '../app-window'
import { preloadPanel, Rig } from './rig'

export type LoungeProps = Notifications & {
  lounge: ReactNode
  loungeDock?: ReactNode
  onLoungeVisible?: (visible: boolean) => void
  onCloseLounge?: () => void
  appStatus?: Partial<Record<DockApp, DisplayStatus>>
}

export function Console({ initialApp, lounge, loungeDock, appStatus, account, onLoungeVisible, onCloseLounge,
  initiallyPowered = false, ...notifications }: LoungeProps & {
  initiallyPowered?: boolean
  initialApp?: DockApp
  account?: AccountSource
}) {
  const { openLounge } = notifications
  const stack = useWindowStack<DockApp>(initialApp ? [initialApp] : openLounge ? ['Lounge'] : [])
  const state = useSettings(account)
  const { value, wallpaper } = state.settings
  const factory = value('icon style') === 'Factory'
  const [mounted, setMounted] = useState(false)
  const requested = stack.active === 'Settings'
  const active = stack.active
  const [region, setRegion] = useState(0)
  const statuses = {
    Radio: { text: import.meta.env.VITE_RADIO_BASE_URL ? radio.maker : radio.caption + '  ' + radio.title },
    Settings: { text: state.tabLabel },
    Sidedesert: { text: 'Terminal' },
    Lounge: undefined,
    ...appStatus,
  }
  const ignition = useRef<HTMLAudioElement>(null)
  const [powerMode, setPowerMode] = useState<'off' | 'on' | 'startup'>(initiallyPowered ? 'on' : 'off')
  const power = powerMode !== 'off'
  const boot = powerMode === 'startup'
  const [warm, setWarm] = useState(false)
  const idle = power && !boot && !stack.windows.length
  useEffect(() => {
    const phone = matchMedia('(pointer: coarse) and (max-width: 535px)')
    const update = () => startTransition(() => setWarm(phone.matches))
    const timer = setTimeout(update, 350)
    phone.addEventListener('change', update)
    return () => {
      clearTimeout(timer)
      phone.removeEventListener('change', update)
    }
  }, [])
  const preparing = idle && warm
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
    if (!requested || mounted) return
    preloadPanel()
    setMounted(true)
  }, [requested, mounted])

  useEffect(() => {
    const room = root.current
    const viewport = window.visualViewport
    if (!room || !viewport) return
    let width = window.innerWidth
    let restingHeight = window.innerHeight
    const fit = () => {
      if (width !== window.innerWidth || !room.querySelector(':is(.browser-rail-keys textarea, .aq-float input, .aq-compose input):focus')) {
        width = window.innerWidth
        restingHeight = window.innerHeight
      }
      const height = Math.min(document.documentElement.clientHeight, viewport.height)
      room.toggleAttribute('data-occluded', Math.abs(viewport.scale - 1) < 0.01 && Math.max(restingHeight, window.innerHeight) - height > 120)
      room.style.setProperty('--visible-height', height + 'px')
      room.style.setProperty('--visible-top', viewport.offsetTop + 'px')
    }
    fit()
    room.addEventListener('focusin', fit)
    window.addEventListener('resize', fit)
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      room.removeEventListener('focusin', fit)
      window.removeEventListener('resize', fit)
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
      room.removeAttribute('data-occluded')
      room.style.removeProperty('--visible-height')
      room.style.removeProperty('--visible-top')
    }
  }, [])
  const [volume, setVolume] = useState(65)
  const { shutter, phosphorCanvas, open, moving, settledOpen, closing, rackPowered } = useCarriage(requested, mounted, power, volume)
  const focusedSide = useRef<boolean | undefined>(open)
  const showLounge = useEffectEvent(() => {
    closeSettings()
    stack.open('Lounge')
  })
  useEffect(() => {
    if (openLounge) showLounge()
  }, [openLounge])
  const [shortStage, setShortStage] = useState(false)
  const dockPosition = value('position')
  const sideDock = active === 'Lounge' && shortStage && dockPosition === 'Bottom' && value('auto-hide') !== 'On'
  const visible = power && !moving && active === 'Lounge'
  useLayoutEffect(() => {
    const front = shutter.current && shutter.current.querySelector<HTMLElement>('.sv-front')
    const screen = front && front.querySelector<HTMLElement>('.aqua-window')
    const stage = screen && screen.parentElement
    if (!front || !screen || !stage || !power || active !== 'Lounge') return

    const follow = () => {
      setShortStage(front.clientHeight < 360 && front.clientWidth > front.clientHeight)
      if (!screen.hasAttribute('data-positioned') || screen.dataset.zoom === 'true') {
        front.removeAttribute('data-over-dock')
        front.style.removeProperty('--dock-x')
        front.style.removeProperty('--dock-y')
        return
      }
      const gap = stage.clientHeight * .02
      const bottom = screen.offsetTop + screen.offsetHeight
      front.toggleAttribute('data-over-dock', bottom > stage.clientHeight)
      front.style.setProperty('--dock-x', (screen.offsetLeft + (screen.offsetWidth - stage.clientWidth) / 2) + 'px')
      front.style.setProperty('--dock-y', (bottom + gap - stage.clientHeight) + 'px')
    }
    const position = new MutationObserver(follow)
    position.observe(screen, { attributes: true, attributeFilter: ['style', 'data-zoom', 'data-positioned'] })
    const stopObserving = observeSize(follow, front, stage, screen)
    return () => {
      position.disconnect()
      stopObserving()
      front.removeAttribute('data-over-dock')
      front.style.removeProperty('--dock-x')
      front.style.removeProperty('--dock-y')
    }
  }, [active, power, shutter])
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
        <audio ref={ignition} src={chime} preload="auto" />
        <div className="sv-fixed service-toolbar relative z-1">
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
          <div ref={bay} className="sv-back service-bay pointer-coarse:transform-gpu absolute inset-0 overflow-auto flex"
            aria-hidden={!settledOpen}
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
            <div
              className={`sv-front service-desktop absolute inset-0 isolate flex flex-col justify-end bg-ink overflow-auto ${boot ? 'hibari-desktop motion-safe:animate-[hibari-reception_calc(2_*_var(--beat))_var(--ease-control)_var(--desktop-start)_both]' : ''}`}
              data-drag-surface=""
              data-position={sideDock ? 'Right' : dockPosition}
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
                      filter: `brightness(${value('brightness')}) saturate(${value('saturation')})`,
                    }}
                  />
                  <div inert={preparing} aria-hidden={preparing || undefined}
                    className={`sv-workspace z-2 flex flex-1 min-w-0 min-h-0 pointer-coarse:transform-gpu
                      [&[inert]]:-z-2 [&[inert]_.aq-display_*]:[animation-play-state:paused]
                      [@media(max-width:600px)_and_(orientation:portrait)]:has-[.camera-dock]:flex-col`}>
                    <HardwareVolume.Provider value={volume}>
                      <div className={previewStage}>
                        <ChatEnabled.Provider value={!preparing}>
                          {windows.map((entry, index) => entry.id !== 'Settings' &&
                            <AppWindow region={region} powered={power} lounge={lounge} key={entry.id} entry={entry} layer={index + 1} stack={stack} />)}
                        </ChatEnabled.Provider>
                      </div>
                      {stack.windows.some(entry => entry.id === 'Lounge' && !entry.minimized) && loungeDock}
                    </HardwareVolume.Provider>
                  </div>
                  <DesktopDock stack={stack} factory={factory} />
                </>
              )}
            </div>
            {boot && <div className={`
              hibari-ignition absolute inset-0 grid place-content-center justify-items-center gap-(--space-32)
              text-(--screen-phosphor)
            `}>
              <div className="hibari-wings [&_svg]:block [&_svg]:fill-current motion-reduce:animate-none"><Skylark /></div>
              <div className="hibari-model [transform:scale(2)] animate-[hibari-spread_var(--beat)_steps(12)_var(--title-start)_both] motion-reduce:[animation:hibari-light_0s_linear_var(--title-start)_backwards]"><GlyphText emphasis="peak">SHIBA II</GlyphText></div>
              <div className={`
                hibari-origin animate-[hibari-light_var(--duration-picker)_linear_var(--chime-start)_both] motion-reduce:[animation:hibari-light_0s_linear_var(--title-start)_backwards]
                motion-reduce:[animation-delay:var(--chime-start)]
              `} onAnimationStart={playChime}><FactoryMark /></div>
            </div>}
            <div aria-hidden="true" className="sv-raster [background:repeating-linear-gradient(transparent_0_2px,var(--dark)_2px_3px)] absolute inset-0 m-auto pointer-events-none opacity-0" />
            <div aria-hidden="true" className="sv-bloom max-h-full [backdrop-filter:blur(9px)_contrast(2.5)_brightness(.78)] absolute inset-0 m-auto pointer-events-none opacity-0 mix-blend-screen" />
            <canvas ref={phosphorCanvas} aria-hidden="true" className="sv-phosphor absolute inset-0 m-auto pointer-events-none opacity-100 w-full h-[160px]" />
          </div>
          <div className="sv-sparks [&>canvas]:size-full text-(--hardware-brass-highlight) absolute inset-0 pointer-events-none size-full" aria-hidden="true" />
        </div>
      </main>
    </div>
  )
}
