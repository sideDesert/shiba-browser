import type { ComponentProps, ReactNode } from 'react'
import { Button } from './button'

const sizes = {
  regular: 'px-(--space-em-100)',
  compact: 'px-(--space-em-35)',
  icon: 'px-(--space-em-65)',
  screening: `px-(--space-em-100) text-[length:var(--type-scale-104)]
    @max-[840px]/aqua:px-(--space-em-70) @max-[840px]/aqua:text-[length:var(--type-scale-95)]
    aqua-narrow:[&&]:text-[length:var(--type-scale-90)]
    @max-[535px]/aqua:whitespace-normal @max-[535px]/aqua:[&&&]:text-[length:var(--type-micro)]
    @max-[535px]/aqua:[&&]:px-(--space-em-35)`,
}
type KeyProps = Omit<ComponentProps<typeof Button>, 'variant' | 'size'> & {
  size?: keyof typeof sizes
  primary?: boolean
  children: ReactNode
}

export function Key({ primary, size = 'regular', children, ...props }: KeyProps) {
  return <Button type="button" {...props} size="row" variant="unstyled">
    <span data-primary={primary} className={`shiba-aqua-key aq-key flex gap-1.5 items-center justify-center whitespace-nowrap
      min-h-[1.82em] py-(--space-em-12) rounded-(--radius-relative-200) font-semibold ${sizes[size]}
      ${size === 'screening' ? '' : 'text-[length:var(--type-scale-92)]'}`}>
      {typeof children === 'string' ? <span>{children}</span> : children}
    </span>
  </Button>
}
