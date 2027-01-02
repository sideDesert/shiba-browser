import { useId, type ReactNode } from 'react'
import { createParts } from '@ui-sdk/react/primitive'
import { GlyphScreen } from './glyph-screen'
import { GlyphMarquee, GlyphText } from './glyph-text'
import { OsTooltip, OsTooltipRail } from './os-tooltip'
import { AnalogButton } from './analog-button'
import { windowGeometry } from './window-geometry'

const windowMoveClasses = `window-move [&>.shiba-screen]:justify-self-center [&>.shiba-screen]:max-w-full
  @min-[360px]/handle:[&>.shiba-screen]:max-w-[calc(100%_-_48px)]
  [&>.shiba-screen]:pointer-events-none focus-visible:[outline:1px_solid_var(--chrome-focus-ring)]
  focus-visible:-outline-offset-2`

const deskWindowClasses = `desk-window absolute left-[6%] top-[8%] w-[min(78%,440px)] h-[min(78%,310px)] grid
  [grid-template-rows:var(--window-titlebar-height)_minmax(0,1fr)] min-h-0 min-w-0 overflow-hidden
  data-[focused=true]:[--acrylic-elevation:0_10px_28px_var(--window-focused-shadow)]
  data-[zoom=true]:inset-0 data-[zoom=true]:h-auto data-[zoom=true]:w-auto
  has-[>.window-grip:focus-visible]:outline-offset-2 has-[>.window-grip:focus-visible]:[outline:2px_solid_var(--focus-ring)]
  [&[data-window-size=handbook]:not([data-positioned],[data-zoom=true])]:w-[min(96%,780px)]
  [&[data-window-size=handbook]:not([data-positioned],[data-zoom=true])]:h-[min(90%,606px)]
  [&[data-window-size=handbook]:not([data-positioned],[data-zoom=true])]:left-[max(2%,50%_-_390px)]
  [&[data-window-size=handbook]:not([data-positioned],[data-zoom=true])]:top-[max(5%,50%_-_303px)]
  data-[window-size=wide]:[&:not([data-zoom=true],[data-positioned])]:h-[min(82%,360px)]
  data-[window-size=wide]:[&:not([data-zoom=true],[data-positioned])]:w-[min(88%,520px)]
  [.sv-front[data-title=Slim]_&]:[--window-titlebar-height:var(--space-24)]
  text-(--text) rounded-md [&[hidden]]:hidden [&>.os-tooltip-host>.desk-window-title]:h-full`

const deskWindowTitleClasses = `desk-window-title relative flex items-center [border-bottom:1px_solid_var(--rim)]
  py-0 px-(--space-8) text-(length:--type-label) select-none font-semibold`

const windowActionControlsClasses = "window-action-controls gap-(--space-4) flex items-center relative z-1"

const deskWindowHeaderClasses = `desk-window-header flex-none min-w-0 py-(--space-8) px-(--window-content-padding)
  [border-bottom:1px_solid_var(--rim)] [background:var(--workbench)] [&:has(.desk-window-heading)]:grid
  [&:has(.desk-window-heading)]:gap-(--space-6) [&:has(.desk-window-heading)]:scheme-dark
  [&:has(.desk-window-heading)]:[background:var(--faceplate-texture)]
  [&:has(.desk-window-heading)]:[border-bottom:0]`

const windowGripClasses = `window-grip absolute z-2 block size-[12px] min-h-0 min-w-0 m-0 p-0 border-0 [background:transparent]
  rounded-none touch-none [box-shadow:none] focus-visible:outline-none
  pointer-fine:data-[resize-handle=se]:[clip-path:polygon(0_45%,45%_45%,45%_0,100%_0,100%_100%,0_100%)]
  pointer-coarse:[.aqua-window_&::after]:top-0 pointer-coarse:data-[resize-handle=se]:size-(--window-titlebar-touch)
  pointer-coarse:[.aqua-window_&]:[clip-path:polygon(0_50%,84%_50%,84%_0,100%_0,100%_100%,0_100%)]
  pointer-coarse:[clip-path:polygon(0_50%,66%_50%,66%_0,100%_0,100%_100%,0_100%)] pointer-coarse:[&:not([data-resize-handle=se])]:hidden`

const gripInk = {
  hibari: 'text-(--hardware-ivory)',
  sidedesert: 'text-(--sidedesert-ink)',
  lounge: `text-(--lounge-brand-light)
    [.desk-window-body:has(.aq-case[data-screening=false])~.window-grip>&]:text-(--lounge-text)
    [.desk-window-body:has(.aq-case[data-screening=true])~.window-grip>&]:text-(--lounge-video-ink)`,
}

const sidedesertDisplayClasses = `sidedesert-display [--screen-phosphor:var(--sidedesert-ink)] [--screen-dormant:var(--sidedesert-dormant)]
  [--screen-glass:var(--sidedesert-glass)]`

const parts = createParts(windowGeometry, { root: 'section', grip: 'button' })
const horizontal = 'inset-x-[12px] h-[5px] w-auto'
const vertical = 'inset-y-[12px] w-[5px] h-auto'
const edges = [
  ['n', 'top', 'top-0 ' + horizontal], ['ne', 'top right', 'top-0 right-0'],
  ['e', 'right', 'right-0 ' + vertical], ['se', 'bottom right', 'bottom-0 right-0'],
  ['s', 'bottom', 'bottom-0 ' + horizontal], ['sw', 'bottom left', 'bottom-0 left-0'],
  ['w', 'left', 'left-0 ' + vertical], ['nw', 'top left', 'top-0 left-0'],
] as const

const controlMarks = {
  Close: 'M2.5 2.5l7 7m0-7-7 7',
  Minimize: 'M2 6h8',
  Maximize: 'M2 2h8v8H2Z',
  Restore: 'M1.5 4.5h6v6h-6ZM4.5 2V1.5h6v6H10',
} as const

type WindowProps = {
  title: string
  active: boolean
  maximized: boolean
  hidden: boolean
  inert?: boolean
  zIndex: number
  onFocus: () => void
  onMaximize: (event: React.MouseEvent<HTMLElement>) => void
  children: ReactNode
  variant: 'hibari' | 'sidedesert' | 'lounge'
  onDragRestore?: () => void
  onClose: () => void
  onMinimize: () => void
  actions?: ReactNode
}

const loungeDisplay = '[--screen-phosphor:var(--tomoshibi-phosphor)] [--screen-dormant:var(--tomoshibi-dormant)] [--screen-glass:var(--tomoshibi-glass)]'

export function Window(props: WindowProps) {
  const { title, active, maximized, hidden, zIndex, variant, children } = props
  const id = useId()
  const focus = () => { if (!active) props.onFocus() }
  const lounge = props.variant === 'lounge'
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
  const [minWidth, minHeight] = !lounge ? [200, 132] : touch ? [300, 240] : [340, 300]
  const handle = <parts.Grip id={id + '-title'} side="move" render={<div />} tabIndex={maximized ? -1 : 0}
    className={windowMoveClasses} onDoubleClick={props.onMaximize} aria-label={title + ' window title bar'}
    aria-description={maximized ? 'Double-click to restore' : 'Double-click to maximize · Drag or use the arrow keys to move'}>
    <GlyphScreen size="tooltip" density="fine">
      <GlyphMarquee onlyOverflow><GlyphText>{title}</GlyphText></GlyphMarquee>
    </GlyphScreen>
  </parts.Grip>

  return <parts.Root onDragRestore={props.onDragRestore} data-window-variant={variant}
    title={title} maximized={maximized} minWidth={minWidth} minHeight={minHeight}
    inert={props.inert} aria-hidden={props.inert || undefined}
    className={deskWindowClasses + ' acrylic' + (lounge ? ' aqua-window' : '')}
    data-window-size={lounge ? undefined : title === 'Handbook' ? 'handbook' : 'wide'} data-app={title} data-focused={active} data-zoom={maximized}
    hidden={hidden} style={{ zIndex }} aria-label={title + ' window'} onFocusCapture={focus} onPointerDownCapture={focus}>
      <OsTooltipRail placement="window" trackClassName={variant === 'sidedesert' ? sidedesertDisplayClasses : lounge ? loungeDisplay : undefined}>
        <header className={deskWindowTitleClasses + (lounge ? ' ' + loungeDisplay : '')}>
          <div className={windowActionControlsClasses}>
            {(['Close', 'Minimize', maximized ? 'Restore' : 'Maximize'] as const).map((action, index) =>
              <OsTooltip key={index} label={action}>
                <AnalogButton size="window" light="amber" label={action + ' ' + title}
                  onClick={action === 'Close' ? props.onClose : action === 'Minimize' ? props.onMinimize : props.onMaximize}>
                  <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor"
                    strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
                    <path d={controlMarks[action]} />
                  </svg>
                </AnalogButton>
              </OsTooltip>)}
          </div>
          {handle}
          {props.actions && <div className="window-titlebar-actions relative z-1 flex gap-(--space-4) ms-auto">{props.actions}</div>}
        </header>
      </OsTooltipRail>
      <div className="desk-window-body">{children}</div>
    {!maximized && edges.map(([side, label, placement]) =>
      <parts.Grip key={side} id={id + '-' + side} side={side} type="button" className={windowGripClasses + ' ' + placement}
        tabIndex={side === 'se' ? 0 : -1} aria-label={'Resize ' + title + ' from ' + label}
        aria-description="Arrow keys, Shift for larger steps">
        {side === 'se' && (
          <svg aria-hidden viewBox="0 0 16 16" className={'pointer-events-none absolute bottom-(--space-4) right-(--space-4) hidden size-(--space-16) pointer-coarse:block ' + gripInk[variant]}
            fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
            <path d="M3 13 13 3M9 13l4-4" />
          </svg>
        )}
      </parts.Grip>)}
  </parts.Root>
}

export function WindowAction({ label, pressed, onClick, children }: {
  label: string; pressed: boolean; onClick: () => void; children: ReactNode
}) {
  return <OsTooltip label={label}>
    <AnalogButton size="window" light="amber" label={label} pressed={pressed} onClick={onClick}>{children}</AnalogButton>
  </OsTooltip>
}

export function WindowDetails({ heading, caption }: { heading: string; caption: string }) {
  return <>
    <header className={deskWindowHeaderClasses}>
      <GlyphScreen size="compact" density="fine">
        <h2 className="desk-window-heading m-0 min-w-0">
          <GlyphMarquee onlyOverflow><GlyphText>{heading}</GlyphText></GlyphMarquee>
        </h2>
      </GlyphScreen>
      <p>{caption}</p>
    </header>
    <div className="desk-window-content flex-1 min-w-0 min-h-0 overflow-auto overscroll-contain" />
  </>
}
