import { useRef, useState } from 'react'
import type { ControlPadInput } from './use-control-pad'

const marker = '\u200b'

export function useMobileKeyword(send: (input: ControlPadInput) => void) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [open, setOpen] = useState(false)

  function key(key: string) {
    send({ type: 'key_press', data: { key, mod: [] } })
  }

  function flush(field: HTMLTextAreaElement) {
    if (!field.value) key('Backspace')
    const text = field.value.replace(marker, '')
    field.value = marker
    field.setSelectionRange(1, 1)
    for (const char of text) key(char === '\n' ? 'Enter' : char)
  }

  return {
    open,
    toggle() {
      if (!ref.current) return
      if (open) ref.current.blur()
      else ref.current.focus({ preventScroll: true })
    },
    input: {
      ref,
      defaultValue: marker,
      onFocus() {
        if (ref.current) ref.current.setSelectionRange(1, 1)
        setOpen(true)
      },
      onBlur: () => setOpen(false),
      onInput(event: React.FormEvent<HTMLTextAreaElement>) {
        if (!(event.nativeEvent as InputEvent).isComposing) flush(event.currentTarget)
      },
      onCompositionEnd(event: React.CompositionEvent<HTMLTextAreaElement>) {
        flush(event.currentTarget)
      },
      onPaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
        event.preventDefault()
        const text = event.clipboardData.getData('text/plain')
        if (text) send({ type: 'clipboard_paste', data: { text } })
      },
    },
  }
}
