import type { ComponentProps } from 'react'
import { PlaneIcon } from '@solar-icons/react/linear'
import { Button } from './button'
import { Input, type TextInputProps } from './input'
import { IconTooltipButton } from './icon-tooltip-button'

type MessageComposerProps = TextInputProps & {
  canSend: boolean
  showSendLabel?: boolean
  focusableWhenDisabled?: boolean
  trailingAction?: never
}

export function MessageComposer({ canSend, showSendLabel, focusableWhenDisabled, ...input }: MessageComposerProps) {
  const action = showSendLabel
    ? <Button variant="primary" type="submit" disabled={!canSend}>Send</Button>
    : <IconTooltipButton size="composer" variant="primary" type="submit" disabled={!canSend} focusableWhenDisabled={focusableWhenDisabled}
        onMouseDown={event => event.preventDefault()}
        tooltipOffset={10} className="room-chat-send" aria-label="Send message">
        <PlaneIcon aria-hidden="true" />
      </IconTooltipButton>
  return <Input {...input} trailingAction={action} />
}

export function MessageLog({ label, ...props }: Omit<ComponentProps<'div'>, 'role'> & { label: string }) {
  return <div {...props} role="log" aria-label={label} aria-live="polite" aria-relevant="additions" />
}
