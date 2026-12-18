import { Button as SDKButton } from '@ui-sdk/react/button'
import type { ComponentProps } from 'react'

import './button.css'

type ButtonProps = Omit<ComponentProps<typeof SDKButton>, 'className' | 'size'> & {
  variant?: 'secondary' | 'primary' | 'ghost' | 'overlay' | 'unstyled'
  size?: 'launcher' | 'clear' | 'collapsible' | 'list' | 'small' | 'bar' | 'shortcut' | 'taskbar' | 'stack' | 'row' | 'notification' | 'conversation' | 'card' | 'tile' | 'compact' | 'regular' | 'toolbar' | 'reply' | 'reply-close' | 'composer' | 'mobile-touch' | 'touch'
  iconOnly?: boolean
  tone?: 'danger'
  className?: string
}

export function Button({ variant = 'secondary', size, iconOnly, tone, className, ...props }: ButtonProps) {
  const classes = [variant !== 'unstyled' && 'shiba-button', iconOnly && 'shiba-icon-button', className]
  return <SDKButton data-variant={variant} data-size={size} data-tone={tone} className={classes.filter(Boolean).join(' ')} {...props} />
}
