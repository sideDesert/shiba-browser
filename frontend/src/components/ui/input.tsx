import { Label } from './field'
import type { ComponentProps } from 'react'
import { Input as SDKInput } from '@ui-sdk/react/input'
import { Textarea } from '@ui-sdk/react/textarea'

export const fieldChromeClasses = `forced-colors:focus-within:[--field-focus:Highlight]
  [--field-border:var(--rim)] [border:1px_solid_var(--field-border)] [box-shadow:none]
  focus-within:[--field-border:var(--field-focus)] focus-within:outline-none focus-within:[box-shadow:none]`

export const embeddedFieldClasses = '[&>:is(input,textarea):focus]:outline-none [&>:is(input,textarea):focus]:[box-shadow:none]'

const fieldInputClasses = `pointer-coarse:[&[data-field-size=message]]:min-h-11! w-full min-w-0 min-h-[34px] py-(--space-6) px-(--space-8) rounded-md [background:var(--raised)] text-(--text)
  handheld:min-h-[44px] handheld:text-(length:--text-base)
  [&.tomoshibi-input]:[font:400_var(--type-control)/var(--space-20)_Helvetica_Neue,Arial,sans-serif]
  handheld:[&.tomoshibi-input[data-field-size=message]]:text-(length:--text-base)
  [&.tomoshibi-input]:rounded-sm
  [&.tomoshibi-input]:[background:linear-gradient(var(--tomoshibi-enamel-shade),transparent_var(--space-3)),var(--raised)]
  [&.tomoshibi-input]:caret-(--field-focus)
  [&.tomoshibi-input[data-density=compact]]:min-h-(--space-24)
  [&.tomoshibi-input[data-density=compact]]:h-(--space-24) [&.tomoshibi-input[data-density=compact]]:py-0
  [&.tomoshibi-input[data-field-size=search]]:text-(length:--type-body)
  [[data-finish='Tape_deck']_&.tomoshibi-input]:rounded-md
  [[data-finish='Tape_deck']_&.tomoshibi-input]:[background:linear-gradient(var(--tomoshibi-linen),var(--tomoshibi-enamel-light))]
  [[data-finish='Tape_deck']_&.tomoshibi-input]:text-(--tomoshibi-bezel)
  [[data-finish='Tape_deck']_&.tomoshibi-input[data-field-size=message]]:h-(--toolbar-control-height)
  [[data-finish='Tape_deck']_&.tomoshibi-input[data-field-size=message]]:px-(--space-12)
  [&.tomoshibi-input::placeholder]:text-(--muted)
  @max-[535px]/aqua:[[data-finish='Tape_deck']_&.tomoshibi-input[data-field-size=message]]:h-(--space-32)
  @max-[535px]/aqua:[[data-finish='Tape_deck']_&.tomoshibi-input[data-field-size=message]]:px-(--space-8)`

export type TextInputProps =
  | (ComponentProps<typeof SDKInput> & { touchLabel?: boolean; embedded?: boolean; multiline?: false })
  | (ComponentProps<typeof Textarea> & { multiline: true })

type InputProps =
  | (TextInputProps & { kind?: 'text' })
  | (ComponentProps<'input'> & { kind: 'file'; embedded?: boolean })
  | (ComponentProps<'input'> & { kind: 'hidden' })
  | (ComponentProps<'input'> & { kind: 'range' })
  | (ComponentProps<'textarea'> & { kind: 'keyboard' })
  | (ComponentProps<'input'> & { kind: 'command' })

export function Input(props: InputProps) {
  if (props.kind === 'keyboard') {
    const { kind, className = '', ...field } = props
    return <textarea {...field} className={'size-px text-base ' + className} />
  }
  if (props.kind === 'command') {
    const { kind, ...field } = props
    return <input {...field} />
  }
  if (props.kind === 'range' || props.kind === 'hidden') {
    const { kind, ...field } = props
    return <input {...field} type={kind} />
  }
  if (props.kind === 'file') {
    const { kind, embedded, ...field } = props
    return <input {...field} type={kind} data-shiba-field={embedded ? undefined : ''}
      className={embedded ? field.className : [fieldInputClasses, fieldChromeClasses, field.className].filter(Boolean).join(' ')} />
  }

  if (props.multiline) {
    const { kind, multiline, ...field } = props
    return <Textarea {...field} data-shiba-field=""
      className={state => [fieldInputClasses, fieldChromeClasses, typeof field.className === 'function' ? field.className(state) : field.className].filter(Boolean).join(' ')} />
  }
  const { kind, multiline, embedded, touchLabel, ...field } = props
  const input = <SDKInput {...field} data-shiba-field={embedded ? undefined : ''}
      className={embedded ? field.className : state => [fieldInputClasses, fieldChromeClasses, typeof field.className === 'function' ? field.className(state) : field.className].filter(Boolean).join(' ')} />
  return touchLabel ? <Label className="contents pointer-coarse:[&&]:flex pointer-coarse:min-w-0 pointer-coarse:min-h-(--toolbar-touch-height) pointer-coarse:items-center">{input}</Label> : input
}
