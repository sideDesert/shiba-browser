import { useId, type ComponentProps, type ReactNode } from 'react'
import { createParts } from '@ui-sdk/react/primitive'
import { CloseIcon, FullScreenIcon, MinimizeIcon, MinusIcon } from '@solar-icons/react/linear'
import { Button } from './button'
import { IconTooltipButton } from './icon-tooltip-button'
import { windowGeometry } from './window-geometry'
import './window.css'

const parts = createParts(windowGeometry, { root: 'section', grip: 'button' })
const edges = {
  n: 'top', ne: 'top right', e: 'right', se: 'bottom right',
  s: 'bottom', sw: 'bottom left', w: 'left', nw: 'top left',
} as const

const controlMarks = {
  Close: 'M2.5 2.5l7 7m0-7-7 7',
  Minimize: 'M2 6h8',
  Maximize: 'M2 7v3h3M2 10l3.5-3.5M7 2h3v3M10 2 6.5 5.5',
  Restore: 'M2 7h3v3M2 10l3-3M10 5H7V2m0 3 3-3',
} as const

function WindowControl({ action, title, onClick }: { action: keyof typeof controlMarks; title: string; onClick: () => void }) {
  return <Button variant="unstyled" type="button" title={action} aria-label={action + ' ' + title} onClick={onClick}>
    <svg width="8" height="8" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="var(--solar-stroke-width, 2)" strokeLinecap="round" strokeLinejoin="round"><path d={controlMarks[action]} /></svg>
  </Button>
}

export function WindowTitlebar({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return <header className="desk-window-title">
    {children}
    {actions && <div className="window-titlebar-actions">{actions}</div>}
  </header>
}

export function WindowHeader({ className = '', ...props }: ComponentProps<'header'>) {
  return <header {...props} className={'desk-window-header ' + className} />
}

export function WindowContent({ padded = true, className = '', ...props }: ComponentProps<'div'> & { padded?: boolean }) {
  return <div {...props} className={'desk-window-content ' + className} data-padded={padded || undefined} />
}

type WindowControlsProps = {
  onClose: () => void
  onMinimize: () => void
  onMaximize: () => void
  maximized: boolean
  className?: string
} & ({ mode?: 'window'; title: string } | { mode: 'fullscreen' })

export function WindowControls(props: WindowControlsProps) {
  const { onClose, onMinimize, onMaximize, maximized, className = '' } = props
  const fullscreen = props.mode === 'fullscreen'
  const actions = [
    { id: 'close', action: 'Close', icon: CloseIcon, label: 'Close window', onClick: onClose },
    { id: 'minimize', action: 'Minimize', icon: MinusIcon, label: 'Minimize window', onClick: onMinimize },
    { id: 'maximize', action: maximized ? 'Restore' : 'Maximize', icon: maximized ? MinimizeIcon : FullScreenIcon,
      label: maximized ? 'Exit fullscreen' : 'Fullscreen', onClick: onMaximize },
  ] as const
  return <div className={('desk-lights ' + className).trim()} aria-label={fullscreen ? 'Window controls' : undefined}>
    {actions.map(({ id, action, label, icon: Icon, onClick }) => fullscreen
      ? <IconTooltipButton key={id} tooltipSide="bottom" variant="unstyled" iconOnly={false} aria-label={label} onClick={onClick}>
          <Icon size={8} />
        </IconTooltipButton>
      : <WindowControl key={id} action={action} title={props.title} onClick={onClick} />)}
  </div>
}

type WindowProps = {
  title: string
  active: boolean
  maximized: boolean
  onFocus: () => void
  onClose: () => void
  onMinimize: () => void
  onMaximize: () => void
  children: ReactNode
  mobile?: boolean
  appId?: string
  className?: string
  zIndex?: number
  hidden?: boolean
  minWidth?: number
  minHeight?: number
  titlebarLabel?: string
  titlebarActions?: ReactNode
}

export function Window({
  title, active, maximized, onFocus, onClose, onMinimize, onMaximize, children,
  appId, mobile = false, className = '', zIndex, hidden = false, minWidth = 200, minHeight = 132, titlebarLabel, titlebarActions,
}: WindowProps) {
  const id = useId()
  const focus = () => { if (!active) onFocus() }
  return <parts.Root title={title} maximized={maximized} minWidth={minWidth} minHeight={minHeight}
    className={('desk-window ' + className).trim()} data-app={appId} data-focused={active} data-zoom={maximized}
    hidden={hidden} style={{ zIndex }} aria-label={title + ' window'} onFocusCapture={focus} onPointerDownCapture={focus}>
    <WindowTitlebar actions={titlebarActions}>
      {mobile ? <h1 className="mobile-window-title">{titlebarLabel ?? title}</h1> : <>
      <WindowControls title={title} maximized={maximized} onClose={onClose} onMinimize={onMinimize} onMaximize={onMaximize} />
      <parts.Grip id={id + "-title"} side="move" render={<span />} tabIndex={maximized ? -1 : 0} className="window-move"
        onDoubleClick={onMaximize} aria-label={title + ' window title bar'}
        title={maximized ? 'Double-click to restore' : 'Double-click to maximize · Drag or use the arrow keys to move'}>{titlebarLabel ?? title}</parts.Grip>
      </>}
    </WindowTitlebar>
    <div className="desk-window-body">{children}</div>
    {!mobile && !maximized && (Object.keys(edges) as Array<keyof typeof edges>).map(side =>
      <parts.Grip key={side} id={id + '-' + side} side={side} type="button" className="window-grip"
        tabIndex={side === 'se' ? 0 : -1} aria-label={'Resize ' + title + ' from ' + edges[side]}
        title={'Resize from ' + edges[side] + ' · Arrow keys, Shift for larger steps'} />)}
  </parts.Root>
}
