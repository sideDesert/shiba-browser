import { Input } from '../../components/ui/input'
import { KeyboardIcon, KeyboardOffIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'
import type { ControlPadInput } from './use-control-pad'
import { useMobileKeyword } from './use-mobile-keyword'

export function MobileKeyboard({ send }: { send: (input: ControlPadInput) => void }) {
  const { open, toggle, input } = useMobileKeyword(send)
  const Icon = open ? KeyboardOffIcon : KeyboardIcon
  return <div className="relative hidden [@media(max-width:660px)]:flex">
    <Input kind="keyboard" {...input} aria-label="Shared browser keyboard" tabIndex={-1}
      className="pointer-events-none absolute size-px opacity-0 text-base"
      autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
    <Button variant="ghost" iconOnly aria-label={open ? 'Hide keyboard' : 'Show keyboard'}
      aria-pressed={open} onMouseDown={event => event.preventDefault()} onClick={toggle}>
      <Icon size={20} aria-hidden="true" />
    </Button>
  </div>
}
