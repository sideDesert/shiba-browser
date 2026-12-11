import type { HTMLAttributes } from 'react'
import { Button } from './button'

type FeedbackProps = Omit<HTMLAttributes<HTMLElement>, 'role'> & {
  tone?: 'status' | 'error'
  as?: 'p' | 'div' | 'span' | 'small'
  onRetry?: () => void
}

export function Feedback({ tone = 'status', as: Text = 'p', onRetry, children, ...props }: FeedbackProps) {
  return <>
    <Text role={tone === 'error' ? 'alert' : 'status'} {...props}>{children}</Text>
    {onRetry && <Button type="button" onClick={onRetry}>Retry</Button>}
  </>
}
