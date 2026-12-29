import type { ComponentProps, ReactNode } from 'react'
import { Button } from './button'

const composer = 'h-(--toolbar-control-height) @max-[535px]/aqua:h-(--space-32) pointer-coarse:min-h-11!'
const icon = 'pointer-coarse:mx-auto w-[calc(var(--space-18)_+_2_*_var(--space-em-65)_+_2px)]'

const sizes = {
  send: composer + ' px-(--space-em-100)',
  attach: composer + ' ' + icon,
  messageAction: 'pointer-coarse:mx-auto rounded-full! text-[length:var(--type-scale-80)]! w-[calc(var(--space-16)_+_2_*_var(--space-em-65)_+_2px)]',
  regular: 'px-(--space-em-100)',
  compact: 'px-(--space-em-35)',
  icon,
  screening: `px-(--space-em-100) text-[length:var(--type-scale-104)]
    @max-[840px]/aqua:px-(--space-em-70) @max-[840px]/aqua:text-[length:var(--type-scale-95)]
    aqua-narrow:[&&]:text-[length:var(--type-scale-90)]
    @max-[535px]/aqua:whitespace-normal @max-[535px]/aqua:[&&&]:text-[length:var(--type-micro)]
    @max-[535px]/aqua:[&&]:px-(--space-em-35)`,
}
type KeyProps = Omit<ComponentProps<typeof Button>, 'size'> & {
  size?: keyof typeof sizes
  primary?: boolean
  children: ReactNode
}

export function Key({ primary, size = 'regular', children, className, ...props }: KeyProps) {
  return <Button type="button" {...props} size="row"
    className={['[font-size:var(--lounge-control-font-size,inherit)]', (size === 'messageAction' || size === 'icon') && 'pointer-coarse:min-h-(--toolbar-touch-height)! pointer-coarse:min-w-(--toolbar-touch-height)!', size === 'screening' && 'pointer-coarse:pt-1 pointer-coarse:pb-1.5', className].filter(Boolean).join(' ')}>
    <span data-size={size} data-primary={primary} className={`shiba-aqua-key aq-key flex gap-1.5 items-center justify-center whitespace-nowrap
      min-h-[1.82em] py-(--space-em-12) rounded-(--radius-relative-200) font-semibold leading-[1.2] ${sizes[size]}
      ${size === 'screening' ? '' : 'text-[length:var(--type-scale-92)]'}`}>
      {typeof children === 'string' ? <span>{children}</span> : children}
    </span>
  </Button>
}
