import type { ComponentProps } from 'react'
import { Button } from './button'
import { LabelTooltip } from './tooltip'

type IconTooltipButtonProps = ComponentProps<typeof Button> & {
  'aria-label': string
  tooltipClassName?: string
  tooltipSide?: 'top' | 'bottom'
  tooltipOffset?: number
}

export function IconTooltipButton({ tooltipClassName, tooltipSide, tooltipOffset, variant = 'ghost', iconOnly = true, ...props }: IconTooltipButtonProps) {
  const button = <Button variant={variant} iconOnly={iconOnly} {...props} />
  if (props.disabled && !props.focusableWhenDisabled) return button
  return <LabelTooltip label={props['aria-label']} side={tooltipSide} sideOffset={tooltipOffset} className={tooltipClassName}>{button}</LabelTooltip>
}
