import { Label } from './field'
import type { ComponentProps, ReactNode } from 'react'
import { Checkbox as Root, CheckboxIndicator } from '@ui-sdk/react/checkbox'

type CheckboxProps = Omit<ComponentProps<typeof Root>, 'children' | 'className'> & {
  children: ReactNode
  size?: 'row'
  className?: string
}

export function Checkbox({ children, size, className = '', ...props }: CheckboxProps) {
  return <Label data-size={size} className={'inline-flex items-center gap-2 wrap-anywhere ' + (size === 'row' ? 'min-h-8 pointer-coarse:min-h-11 ' : '') + className}>
    <Root {...props}><CheckboxIndicator /></Root>
    {children}
  </Label>
}
