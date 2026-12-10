import type { ComponentProps } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import './icon-tooltip-button.css'

type IconTooltipButtonProps = ComponentProps<typeof Button> & {
  'aria-label': string
  tooltipClassName?: string
  tooltipSide?: 'top' | 'bottom'
}

export function IconTooltipButton({ tooltipClassName = '', tooltipSide = 'top', ...buttonProps }: IconTooltipButtonProps) {
  return <Tooltip delay={450} type="label">
    <TooltipTrigger render={<Button {...buttonProps} />} />
    <TooltipContent className={'playground-icon-tooltip ' + tooltipClassName} side={tooltipSide}>
      {buttonProps['aria-label']}
    </TooltipContent>
  </Tooltip>
}
