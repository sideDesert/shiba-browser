import type { ComponentProps } from 'react'

export function MessageLog({ label, ...props }: Omit<ComponentProps<'div'>, 'role'> & { label: string }) {
  return <div {...props} role="log" aria-label={label} aria-live="polite" aria-relevant="additions" />
}
