import { useId, type ReactNode } from 'react'
import { createParts } from '@ui-sdk/react/primitive'
import { Button } from '@ui-sdk/react/button'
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
  return <Button type="button" title={action} aria-label={action + ' ' + title} onClick={onClick}>
    <svg width="8" height="8" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={controlMarks[action]} /></svg>
  </Button>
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
  appId, className = '', zIndex, hidden = false, minWidth = 200, minHeight = 132, titlebarLabel, titlebarActions,
}: WindowProps) {
  const id = useId()
  const focus = () => { if (!active) onFocus() }
  return <parts.Root title={title} maximized={maximized} minWidth={minWidth} minHeight={minHeight}
    className={('desk-window ' + className).trim()} data-app={appId} data-focused={active} data-zoom={maximized}
    hidden={hidden} style={{ zIndex }} aria-label={title + ' window'} onFocusCapture={focus} onPointerDownCapture={focus}>
    <header className="desk-window-title">
      <div className="desk-lights">
        <WindowControl action="Close" title={title} onClick={onClose} />
        <WindowControl action="Minimize" title={title} onClick={onMinimize} />
        <WindowControl action={maximized ? 'Restore' : 'Maximize'} title={title} onClick={onMaximize} />
      </div>
      <parts.Grip id={id + "-title"} side="move" render={<span />} tabIndex={maximized ? -1 : 0} className="window-move"
        onDoubleClick={onMaximize} aria-label={title + ' window title bar'}
        title={maximized ? 'Double-click to restore' : 'Double-click to maximize · Drag or use the arrow keys to move'}>{titlebarLabel ?? title}</parts.Grip>
      {titlebarActions && <div className="window-titlebar-actions">{titlebarActions}</div>}
    </header>
    <div className="desk-window-content [&>:is(.room-chat,.stream-pane)]:h-full">{children}</div>
    {!maximized && (Object.keys(edges) as Array<keyof typeof edges>).map(side =>
      <parts.Grip key={side} id={id + '-' + side} side={side} type="button" className="window-grip"
        tabIndex={side === 'se' ? 0 : -1} aria-label={'Resize ' + title + ' from ' + edges[side]}
        title={'Resize from ' + edges[side] + ' · Arrow keys, Shift for larger steps'} />)}
  </parts.Root>
}
