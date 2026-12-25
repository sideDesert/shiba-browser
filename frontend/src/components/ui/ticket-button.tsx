import type { ReactNode } from 'react'
import { Button } from './button'

const ticketButtonClasses = `ticket-button relative flex min-h-[48px] items-center justify-center gap-2
  px-(--space-17) py-2 rounded-md border border-(--screen-bezel) text-(--ticket-button-primary-text) [font:inherit] [&&]:font-semibold cursor-pointer disabled:cursor-wait
  enabled:active:translate-y-px focus-visible:[outline:2px_solid_var(--tomoshibi-bezel)]
  focus-visible:outline-offset-4 forced-colors:[border:1px_solid_ButtonText]`

type TicketButtonProps = {
  children: string
  compact?: boolean
  disabled?: boolean
}

export function TicketButton({ children, compact = false, disabled }: TicketButtonProps) {
  return (
    <Button variant="unstyled" data-compact={compact} disabled={disabled} type="submit" className={ticketButtonClasses + ' w-full'}>
      <svg aria-hidden="true" className="size-5 shrink-0 fill-current" viewBox="0 0 24 24">
        <path d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4c-.6 2.7-2.7 4.1-5.4 4.1a6.2 6.2 0 1 1 0-12.4c1.6 0 3 .6 4.1 1.6l3-3C17.3 2.8 14.9 1.8 12 1.8a10.2 10.2 0 1 0 0 20.4c5.9 0 9.6-4.1 9.6-10Z" />
      </svg>
      {children}
    </Button>
  )
}

export function TicketAction({ children, compact = false, onClick }: {
  children: ReactNode
  compact?: boolean
  onClick: () => void
}) {
  return <Button variant="unstyled" type="button" className={ticketButtonClasses}
    data-compact={compact} onClick={onClick}>{children}</Button>
}

export function TicketLink({ href, children, newTab = false, compact = false }: {
  href: string
  children: ReactNode
  newTab?: boolean
  compact?: boolean
}) {
  return <Button variant="unstyled" className={ticketButtonClasses} data-compact={compact}
    render={<a href={href} target={newTab ? '_blank' : undefined} rel={newTab ? 'noopener noreferrer' : undefined} />}>
    {children}
  </Button>
}
