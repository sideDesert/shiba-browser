import type { ReactNode } from 'react'
import { EndCallIcon, MonitorIcon } from '@solar-icons/react/linear'
import { IconTooltipButton } from '../../../components/ui/icon-tooltip-button'
import { Feedback } from '../../../components/ui/feedback'

export function ScreeningActions({ className, actions, onLeave, iconSize, chat }: {
  className: string; actions?: ReactNode; onLeave?: () => void; iconSize: number; chat: ReactNode
}) {
  return <div className={'screening-controls ' + className}>
    {actions}
    {onLeave && <IconTooltipButton tone="danger" aria-label="Leave call" onClick={onLeave}>
      <EndCallIcon size={iconSize} aria-hidden="true" />
    </IconTooltipButton>}
    {chat}
  </div>
}

export function ScreeningPlaceholder({ className, iconSize, busy, status, children }: {
  className: string; iconSize: number; busy?: boolean; status: string; children: ReactNode
}) {
  return <div className={'screening-placeholder ' + className} data-busy={busy || undefined}>
    <MonitorIcon size={iconSize} aria-hidden="true" />
    <Feedback>{status}</Feedback>
    {children}
  </div>
}

export function ParticipantHeading({ count, icon }: { count: number | string; icon?: ReactNode }) {
  return <h2>{icon}People <span>{count}</span></h2>
}
