import type { ComponentProps } from 'react'
import { Button } from './button'
import { LabelTooltip } from './tooltip'

type IconTooltipButtonProps = ComponentProps<typeof Button> & {
  'aria-label': string
  tooltipClassName?: string
  tooltipSide?: 'top' | 'bottom'
}

export function IconTooltipButton({ tooltipClassName, tooltipSide, variant = 'ghost', iconOnly = true, ...props }: IconTooltipButtonProps) {
  const button = <Button variant={variant} iconOnly={iconOnly} {...props} />
  if (props.disabled && !props.focusableWhenDisabled) return button
  return <LabelTooltip label={props['aria-label']} side={tooltipSide} className={tooltipClassName}>{button}</LabelTooltip>
}
