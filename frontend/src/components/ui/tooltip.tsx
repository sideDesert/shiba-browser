import type { ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import './tooltip.css'

type LabelTooltipProps = {
  label: string
  children: ReactElement
  side?: 'top' | 'bottom'
  sideOffset?: number
  className?: string
}

export function LabelTooltip({ label, children, side = 'top', sideOffset, className = '' }: LabelTooltipProps) {
  return <Tooltip delay={450} type="label">
    <TooltipTrigger render={children} />
    <TooltipContent className={'shiba-tooltip ' + className} side={side} sideOffset={sideOffset}>{label}</TooltipContent>
  </Tooltip>
}
