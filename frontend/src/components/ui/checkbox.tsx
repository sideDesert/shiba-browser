import type { ComponentProps, ReactNode } from 'react'
import { Checkbox as Root, CheckboxIndicator } from '@ui-sdk/react/checkbox'

type CheckboxProps = Omit<ComponentProps<typeof Root>, 'children' | 'className'> & {
  children: ReactNode
  className?: string
}

export function Checkbox({ children, className = '', ...props }: CheckboxProps) {
  return <label className={'inline-flex items-center gap-2 wrap-anywhere ' + className}>
    <Root {...props}><CheckboxIndicator /></Root>
    {children}
  </label>
}
