import type { ComponentProps } from 'react'
import { Input } from '@ui-sdk/react/input'
import { CloseIcon, MagnifierIcon } from '@solar-icons/react/linear'
import { IconTooltipButton } from './icon-tooltip-button'
import './search-field.css'

type SearchProps = Pick<ComponentProps<typeof Input>, 'ref' | 'onFocus' | 'placeholder' | 'aria-label'> & {
  className?: string
  value: string
  onValueChange: (value: string) => void
}

export function SearchField({ className, value, onValueChange, ...input }: SearchProps) {
  return <div className={className ? 'shiba-search ' + className : 'shiba-search'}>
    <MagnifierIcon className="shiba-search-icon" size={16} aria-hidden="true" />
    <Input {...input} type="search" value={value} onValueChange={onValueChange} />
    {value && <IconTooltipButton className="shiba-button shiba-icon-button shiba-search-clear" data-variant="ghost" aria-label="Clear search" onClick={event => {
      const field = event.currentTarget.parentElement
      const search = field && field.querySelector<HTMLInputElement>('input')
      if (search) search.focus()
      onValueChange('')
    }}><CloseIcon size={14} aria-hidden="true" /></IconTooltipButton>}
  </div>
}
