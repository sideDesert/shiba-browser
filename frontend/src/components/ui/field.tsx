import type { ComponentProps, ReactNode } from 'react'
import { Field as Root, FieldLabel } from '@ui-sdk/react/field'

export function Field({ label, children, className = '' }: { label: ReactNode; children: ReactNode; className?: string }) {
  return <Root className={'shiba-field grid min-w-0 gap-1 ' + className}>
    <FieldLabel>{label}</FieldLabel>
    {children}
  </Root>
}

export { FieldControl } from '@ui-sdk/react/field'

export function Label(props: ComponentProps<'label'>) {
  return <label {...props} />
}
