import { Input, type TextInputProps } from './input'
import { CloseIcon, MagnifierIcon } from '@solar-icons/react/linear'
import { IconTooltipButton } from './icon-tooltip-button'
import './search-field.css'

type SearchProps = Pick<Extract<TextInputProps, { multiline?: false }>, 'ref' | 'maxLength' | 'onFocus' | 'placeholder' | 'aria-label'> & {
  className?: string
  size?: 'regular' | 'large'
  value: string
  onValueChange: (value: string) => void
}

export function SearchField({ className, size, value, onValueChange, ...input }: SearchProps) {
  return <div data-size={size} className={className ? 'shiba-search ' + className : 'shiba-search'}>
    <MagnifierIcon className="shiba-search-icon" size={16} aria-hidden="true" />
    <Input embedded placeholder={input['aria-label']} {...input} type="search" value={value} onValueChange={onValueChange} />
    {value && <IconTooltipButton size="clear" className="shiba-search-clear" variant="ghost" iconOnly type="button" aria-label="Clear search" onClick={event => {
      const field = event.currentTarget.parentElement
      const search = field && field.querySelector<HTMLInputElement>('input')
      if (search) search.focus()
      onValueChange('')
    }}><CloseIcon size={14} aria-hidden="true" /></IconTooltipButton>}
  </div>
}
