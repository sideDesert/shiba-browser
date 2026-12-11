import { Button } from './button'
import { ArrowRightIcon } from '@solar-icons/react/linear'
import './ticket-button.css'

type TicketButtonProps = {
  children: string
  disabled?: boolean
}

export function TicketButton({ children, disabled }: TicketButtonProps) {
  return (
    <Button variant="unstyled" disabled={disabled} type="submit" className="ticket-button">
      <span className="ticket-button__label">{children}</span>
      <span className="ticket-button__stub" aria-hidden="true">
        <ArrowRightIcon size={20} />
      </span>
    </Button>
  )
}
