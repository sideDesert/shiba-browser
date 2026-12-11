import type { ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import './tooltip.css'

type LabelTooltipProps = {
  label: string
  children: ReactElement
  side?: 'top' | 'bottom'
  className?: string
}

export function LabelTooltip({ label, children, side = 'top', className = '' }: LabelTooltipProps) {
  return <Tooltip delay={450} type="label">
    <TooltipTrigger render={children} />
    <TooltipContent className={'shiba-tooltip ' + className} side={side}>{label}</TooltipContent>
  </Tooltip>
}
