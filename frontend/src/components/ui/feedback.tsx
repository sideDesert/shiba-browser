import type { HTMLAttributes } from 'react'
import { Button } from './button'

const sizes = {
  small: 'text-xs',
  empty: 'text-sm p-2.5',
  inset: 'text-xs py-(--space-5) px-2.5',
  reserved: 'text-xs min-h-[2.8em]',
  banner: 'text-xs py-1.5 px-(--window-content-padding)',
  badge: 'text-xs py-1 px-(--space-9)',
  status: 'text-[length:var(--type-feedback)] [&:not(:empty)]:py-2',
  callout: 'text-[length:var(--type-callout)] leading-[1.5] ps-3',
}

type FeedbackProps = Omit<HTMLAttributes<HTMLElement>, 'role'> & {
  size?: keyof typeof sizes
  tone?: 'status' | 'error'
  as?: 'p' | 'div' | 'span' | 'small'
  onRetry?: () => void
}

export function Feedback({ tone = 'status', as: Text = 'p', onRetry, children, size, className = '', ...props }: FeedbackProps) {
  return <>
    <Text data-size={size} className={size ? sizes[size] + ' ' + className : className} role={tone === 'error' ? 'alert' : 'status'} {...props}>{children}</Text>
    {onRetry && <Button type="button" onClick={onRetry}>Retry</Button>}
  </>
}
