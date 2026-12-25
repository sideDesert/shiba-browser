import { observeSize } from '../../lib/observe-size'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GlyphScreen } from './glyph-screen'
import { GlyphText } from './glyph-text'
import { useHardwareSound } from '../../shared/audio/use-sound'

const osTooltipTrackClasses = `os-tooltip-track absolute overflow-clip pointer-events-none z-30 pb-(--space-8) data-[floating]:fixed
  data-[floating]:bottom-auto!`

const osTooltipCarriageClasses = `os-tooltip-carriage relative w-max pt-(--space-8) [translate:-50%_0]
  motion-reduce:data-[open]:transition-none`

const osTooltipWindowClasses = `os-tooltip-window [width:var(--label-width,max-content)] overflow-clip [overflow-clip-margin:var(--space-3)]
  [transition:width_var(--duration-preview)_var(--ease-control)]
  motion-reduce:transition-none`

const osTooltipLabelClasses = `os-tooltip-label flex w-max relative left-1/2 [translate:-50%_0]
  [animation:tooltip-contact_var(--duration-tooltip-extend)_steps(1)]
  motion-reduce:animate-none`

type Target = { element: HTMLElement; label: string; value?: string }
type Rail = { current?: HTMLElement; show: (target: Target) => void; hide: (crossing?: boolean) => void }
const RailContext = createContext<Rail | null>(null)

export function OsTooltipRail({ children, placement = 'bottom', trackClassName = '' }: {
  children: ReactNode
  placement?: 'top' | 'bottom' | 'window'
  trackClassName?: string
}) {
  const play = useHardwareSound()
  const [tooltip, setTooltip] = useState<
    | { phase: 'hidden'; target?: undefined }
    | { phase: 'showing' | 'traversing' | 'hiding'; target: Target }
  >({ phase: 'hidden' })
  const { target } = tooltip
  const visible = tooltip.phase === 'showing' || tooltip.phase === 'traversing'
  const timer = useRef<number>(undefined)
  const host = useRef<HTMLDivElement>(null)
  const floating = placement === 'window'
  const track = useRef<HTMLDivElement>(null)
  const carriage = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLDivElement>(null)

  function hide(crossing = false) {
    clearTimeout(timer.current)
    const retract = () => setTooltip(current => current.target ? { phase: 'hiding', target: current.target } : current)
    if (crossing) timer.current = window.setTimeout(retract, 100)
    else retract()
  }

  function show(next: Target) {
    clearTimeout(timer.current)
    setTooltip(current => {
      const moving = current.phase === 'traversing' ||
        (current.phase === 'showing' && current.target.element !== next.element)
      return { phase: moving ? 'traversing' : 'showing', target: next }
    })
  }

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') hide()
    }
    document.addEventListener('keydown', escape)
    return () => {
      clearTimeout(timer.current)
      document.removeEventListener('keydown', escape)
    }
  }, [])

  useLayoutEffect(() => {
    const rail = track.current
    const display = carriage.current
    const label = text.current
    if (!target || !visible || !rail || !display || !label) return
    const position = () => {
      const key = target.element.getBoundingClientRect()
      if (floating && host.current) {
        const frame = host.current.getBoundingClientRect()
        if (!frame.width || !key.width) {
          hide()
          return
        }
        const above = frame.top >= display.offsetHeight
        rail.dataset.placement = above ? 'top' : 'bottom'
        rail.style.top = (above ? frame.top - rail.offsetHeight : frame.bottom) + 'px'
      }
      const bounds = rail.getBoundingClientRect()
      const center = key.left + key.width / 2 - bounds.left
      const width = label.offsetWidth
      const edge = (display.offsetWidth - label.parentElement!.offsetWidth + width) / 2
      display.style.left = Math.max(edge, Math.min(bounds.width - edge, center)) + 'px'
      display.style.setProperty('--label-width', width + 'px')
    }
    position()
    return observeSize(position, rail, target.element, label, floating ? host.current : null)
  }, [target, visible, floating])

  const rail = <div ref={track} className={(osTooltipTrackClasses + ' ' + trackClassName).trim()} data-placement={floating ? 'top' : placement} data-floating={floating || undefined} aria-hidden={!visible}>
    {target && <div ref={carriage} role="tooltip" className={osTooltipCarriageClasses} data-open={visible}
      onTransitionStart={event => {
        if (event.target !== event.currentTarget) return
        const property = event.nativeEvent.propertyName
        if (property === 'transform') play(visible ? 'extend' : 'retract')
        if (property === 'left' && tooltip.phase === 'traversing') {
          setTooltip({ phase: 'showing', target })
          play('traverse')
        }
      }}
      onTransitionEnd={event => {
        if (!visible && event.propertyName === 'transform') setTooltip({ phase: 'hidden' })
      }}>
      <GlyphScreen size="tooltip" density="fine">
        <div className={osTooltipWindowClasses}>
          <div ref={text} key={target.label} className={osTooltipLabelClasses}>
            <GlyphText>{target.value === undefined ? target.label : target.label + ' ' + target.value}</GlyphText>
          </div>
        </div>
      </GlyphScreen>
    </div>}
  </div>

  return <RailContext.Provider value={{ show, hide, current: visible && target ? target.element : undefined }}>
    <div ref={host} className="os-tooltip-host relative" onPointerLeave={event => {
      if (!event.buttons) hide()
    }} onPointerDown={event => {
      if (!(event.target instanceof HTMLInputElement && event.target.type === 'range')) hide()
    }}>
      {children}
      {floating ? target && createPortal(rail, document.body) : rail}
    </div>
  </RailContext.Provider>
}

export function OsTooltip({ label, value, disabled, children }: { label: string; value?: string; disabled?: boolean; children: ReactElement }) {
  const rail = useContext(RailContext)
  const trigger = useRef<HTMLSpanElement>(null)
  function show(element: HTMLElement) {
    if (!rail) return
    if (disabled) rail.hide()
    else rail.show({ element, label, value })
  }
  useLayoutEffect(() => {
    if (rail && trigger.current && rail.current === trigger.current)
      show(trigger.current)
  }, [label, value, disabled])
  if (!rail) return children
  return <span ref={trigger} className="os-tooltip-trigger flex min-w-0"
    onPointerEnter={event => {
      if (event.pointerType !== 'touch' && !event.buttons) show(event.currentTarget)
    }}
    onPointerDown={event => {
      if (value !== undefined) show(event.currentTarget)
    }}
    onPointerLeave={event => {
      if (!event.buttons || value === undefined) rail.hide(true)
    }}
    onPointerUp={event => {
      if (event.pointerType === 'touch' || !event.currentTarget.matches(':hover')) rail.hide()
    }}
    onPointerCancel={() => rail.hide()}
    onFocus={event => {
      if (event.target.matches(':focus-visible')) show(event.currentTarget)
    }}
    onBlur={event => {
      if (rail.current === event.currentTarget) rail.hide(true)
    }}
    onKeyDown={event => {
      if (event.key === 'Enter' || event.key === ' ') rail.hide()
    }}>
    {children}
  </span>
}
