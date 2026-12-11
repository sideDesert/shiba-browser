import type { ComponentProps } from 'react'
import { ArrowUpIcon } from '@solar-icons/react/linear'
import { Button } from './button'
import { Input } from './input'
import { IconTooltipButton } from './icon-tooltip-button'

type MessageComposerProps = ComponentProps<typeof Input> & {
  canSend: boolean
  showSendLabel?: boolean
  focusableWhenDisabled?: boolean
  trailingAction?: never
}

export function MessageComposer({ canSend, showSendLabel, focusableWhenDisabled, ...input }: MessageComposerProps) {
  const action = showSendLabel
    ? <Button variant="primary" type="submit" disabled={!canSend}>Send</Button>
    : <IconTooltipButton variant="primary" type="submit" disabled={!canSend} focusableWhenDisabled={focusableWhenDisabled}
        className="room-chat-send [@media(pointer:coarse)]:[--button-size:36px]" aria-label="Send message">
        <ArrowUpIcon size={17} aria-hidden="true" />
      </IconTooltipButton>
  return <Input {...input} trailingAction={action} />
}

export function MessageLog({ label, ...props }: Omit<ComponentProps<'div'>, 'role'> & { label: string }) {
  return <div {...props} role="log" aria-label={label} aria-live="polite" aria-relevant="additions" />
}
