import type { ComponentProps, ReactNode } from 'react'
import { Input as SDKInput } from '@ui-sdk/react/input'
import { Textarea } from '@ui-sdk/react/textarea'
import './input.css'

type InputProps =
  | (ComponentProps<typeof SDKInput> & { embedded?: boolean; multiline?: false; trailingAction?: ReactNode })
  | (ComponentProps<typeof Textarea> & { multiline: true; trailingAction?: ReactNode })

export function Input(props: InputProps) {
  const standalone = props.trailingAction || (!props.multiline && props.embedded) ? undefined : ''
  let control
  if (props.multiline) {
    const { multiline, trailingAction, ...field } = props
    control = <Textarea {...field} data-shiba-field={standalone} />
  } else {
    const { multiline, trailingAction, embedded, ...field } = props
    control = <SDKInput {...field} data-shiba-field={standalone} />
  }
  return props.trailingAction ? <div className="shiba-input-action">{control}{props.trailingAction}</div> : control
}
