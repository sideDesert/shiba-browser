import type { ComponentProps, ReactNode } from 'react'
import { Input as SDKInput } from '@ui-sdk/react/input'
import { Textarea } from '@ui-sdk/react/textarea'
import './input.css'

export type TextInputProps =
  | (ComponentProps<typeof SDKInput> & { embedded?: boolean; multiline?: false; trailingAction?: ReactNode })
  | (ComponentProps<typeof Textarea> & { multiline: true; trailingAction?: ReactNode })

type InputProps =
  | (TextInputProps & { kind?: 'text' })
  | (ComponentProps<'input'> & { kind: 'file'; embedded?: boolean })
  | (ComponentProps<'input'> & { kind: 'hidden' })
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
  if (props.kind === 'hidden') {
    const { kind, ...field } = props
    return <input {...field} type={kind} />
  }
  if (props.kind === 'file') {
    const { kind, embedded, ...field } = props
    return <input {...field} type={kind} data-shiba-field={embedded ? undefined : ''} />
  }

  const standalone = props.trailingAction || (!props.multiline && props.embedded) ? undefined : ''
  let control
  if (props.multiline) {
    const { kind, multiline, trailingAction, ...field } = props
    control = <Textarea {...field} data-shiba-field={standalone} />
  } else {
    const { kind, multiline, trailingAction, embedded, ...field } = props
    control = <SDKInput {...field} data-shiba-field={standalone} />
  }
  return props.trailingAction ? <div className="shiba-input-action">{control}{props.trailingAction}</div> : control
}
