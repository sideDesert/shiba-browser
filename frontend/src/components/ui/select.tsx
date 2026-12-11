import type { ComponentProps } from 'react'
import { FieldControl } from '@ui-sdk/react/field'

type SelectProps<Value extends string> = Omit<ComponentProps<'select'>, 'children' | 'multiple' | 'value' | 'defaultValue' | 'onChange'> & {
  options: Readonly<Record<Value, string>>
  value: NoInfer<Value>
  onValueChange: (value: Value) => void
}

export function Select<Value extends string>({ options, value, onValueChange, name, className = '', ...props }: SelectProps<Value>) {
  return <FieldControl name={name} render={<select {...props} value={value}
    className={'min-h-[30px] min-w-0 rounded-[var(--room-radius)] border border-(--rim) bg-(--raised) px-2 text-xs text-(--text) ' + className}
    onChange={event => {
      const selected = event.currentTarget.value
      if (Object.hasOwn(options, selected)) onValueChange(selected as Value)
    }} />}>
    {Object.keys(options).map(key => <option key={key} value={key}>{options[key as Value]}</option>)}
  </FieldControl>
}
