import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, BackspaceIcon, KeyboardIcon, KeyboardOffIcon } from '@solar-icons/react/linear'
import { AnalogButton } from '../../components/ui/analog-button'
import { Input } from '../../components/ui/input'
import { useRef, useState, type RefObject } from 'react'
import { paste, type Send } from './use-control-pad'

const marker = '\u200b'
const shortcuts = [
  ['Tab', 'Tab', 'Tab'],
  ['ArrowLeft', 'Left arrow', <ArrowLeftIcon size={18} />],
  ['ArrowUp', 'Up arrow', <ArrowUpIcon size={18} />],
  ['ArrowDown', 'Down arrow', <ArrowDownIcon size={18} />],
  ['ArrowRight', 'Right arrow', <ArrowRightIcon size={18} />],
  ['Backspace', 'Backspace', <BackspaceIcon size={18} />],
  ['Enter', 'Enter', '↵'],
] as const

export function MobileKeyboard({ send, inputRef }: { send: Send; inputRef?: RefObject<HTMLTextAreaElement | null> }) {
  const localRef = useRef<HTMLTextAreaElement>(null)
  const ref = inputRef ?? localRef
  const [open, setOpen] = useState(false)
  const key = (key: string) => send({ type: 'key_press', data: { key, mod: [] } })
  function toggle() {
    const field = ref.current
    if (!field) return
    if (open) field.blur()
    else field.focus({ preventScroll: true })
  }
  function flush(field: HTMLTextAreaElement) {
    if (!field.value) key('Backspace')
    const text = field.value.replace(marker, '')
    field.value = marker
    field.setSelectionRange(1, 1)
    for (const char of text) key(char === '\n' ? 'Enter' : char)
  }
  const Icon = open ? KeyboardOffIcon : KeyboardIcon
  const label = open ? 'Hide keyboard' : 'Show keyboard'
  return <>
    <div className="browser-rail-keys relative gap-2" data-window-variant="tomoshibi"
      onMouseDown={event => event.preventDefault()}>
      <Input kind="keyboard" ref={ref} defaultValue={marker}
        onFocus={event => { event.currentTarget.setSelectionRange(1, 1); setOpen(true) }}
        onBlur={() => setOpen(false)}
        onInput={event => { if (!(event.nativeEvent as InputEvent).isComposing) flush(event.currentTarget) }}
        onCompositionEnd={event => flush(event.currentTarget)}
        onPaste={event => paste(event.nativeEvent, send)}
        aria-label="Shared browser keyboard" tabIndex={-1}
        className="pointer-events-none absolute opacity-0"
        autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
      <AnalogButton size="rail" light="amber" label={label} pressed={open} onClick={toggle}>
        <Icon size={18} />
      </AnalogButton>
      <AnalogButton size="rail" light="amber" label="Send Escape to shared browser" onClick={() => key('Escape')}>Esc</AnalogButton>
    </div>
    {open && <div className="browser-rail-keys order-first basis-full flex-wrap justify-center gap-1"
      data-window-variant="tomoshibi" role="group" aria-label="Browser keys"
      onMouseDown={event => event.preventDefault()}>
      {shortcuts.map(([value, name, face]) =>
        <AnalogButton key={value} size="rail" light="amber" label={name} onClick={() => key(value)}>{face}</AnalogButton>)}
    </div>}
  </>
}
