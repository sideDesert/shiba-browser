import type { ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'

const shibaTooltipClasses = `shiba-tooltip data-[slot=tooltip-content]:z-30 data-[slot=tooltip-content]:max-w-[185px]
  data-[slot=tooltip-content]:py-(--space-4) data-[slot=tooltip-content]:px-(--space-7)
  data-[slot=tooltip-content]:[border:1px_solid_var(--rim)] data-[slot=tooltip-content]:rounded-md
  data-[slot=tooltip-content]:[background:var(--workbench)] data-[slot=tooltip-content]:text-(--text)
  data-[slot=tooltip-content]:[box-shadow:var(--shadow-md)] data-[slot=tooltip-content]:font-sans
  data-[slot=tooltip-content]:text-(length:--text-xs) data-[slot=tooltip-content]:leading-[1.3]
  data-[slot=tooltip-content]:pointer-events-none`

type LabelTooltipProps = {
  label: string | ReactElement
  children: ReactElement
  side?: 'top' | 'bottom'
  delay?: number
  sideOffset?: number
  className?: string
}

export function LabelTooltip({ label, children, side = 'top', delay = 450, sideOffset, className = '' }: LabelTooltipProps) {
  return <Tooltip delay={delay} type="label">
    <TooltipTrigger render={children} />
    <TooltipContent className={shibaTooltipClasses + ' ' + className} side={side} sideOffset={sideOffset}>{label}</TooltipContent>
  </Tooltip>
}
