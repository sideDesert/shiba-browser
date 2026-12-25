import { fieldChromeClasses, embeddedFieldClasses, Input, type TextInputProps } from './input'
import { CloseIcon, MagnifierIcon } from '@solar-icons/react/linear'
import { IconTooltipButton } from './icon-tooltip-button'

const shibaSearchClasses = `shiba-search relative flex items-center gap-(--space-7) [min-inline-size:0]
  [min-block-size:var(--toolbar-control-height)] [--search-inset:4px] pe-(--search-inset) rounded-md
  [background:var(--raised)] text-(--muted)
  [&_[data-slot=input]]:flex-1 [&_[data-slot=input]]:[min-inline-size:0] [&_[data-slot=input]]:self-stretch
  [&_[data-slot=input]]:[min-block-size:27px] [&_[data-slot=input]]:[block-size:auto] [&_[data-slot=input]]:p-0
  [&_[data-slot=input]]:[--search-icon-clearance:31px] [&_[data-slot=input]]:ps-(--search-icon-clearance)
  [&_[data-slot=input]]:border-0 [&_[data-slot=input]]:[background:transparent] [&_[data-slot=input]]:text-(--text)
  [&_[data-slot=input]]:[box-shadow:none] [&_[data-slot=input]]:text-(length:--text-xs)
  [&_input::-webkit-search-cancel-button]:appearance-none
  handheld:[--toolbar-control-height:var(--toolbar-touch-height)] handheld:pe-0
  handheld:[&_[data-slot=input]]:text-(length:--text-base)
  handheld:[&_.shiba-search-clear]:[--button-size:44px]
  handheld:[&_.shiba-search-clear]:[border:5px_solid_transparent] handheld:[&_.shiba-search-clear]:bg-clip-padding`

const shibaSearchClearClasses = 'shiba-search-clear [--button-size:25px] [--button-ghost-default-text:var(--muted)] rounded-full'

type SearchProps = Pick<Extract<TextInputProps, { multiline?: false }>, 'ref' | 'maxLength' | 'onFocus' | 'placeholder' | 'aria-label'> & {
  className?: string
  value: string
  onValueChange: (value: string) => void
}

export function SearchField({ className, value, onValueChange, ...input }: SearchProps) {
  return <div className={[fieldChromeClasses, embeddedFieldClasses, shibaSearchClasses, className].filter(Boolean).join(' ')}>
    <MagnifierIcon className="shiba-search-icon absolute start-[8px] pointer-events-none" size={16} aria-hidden="true" />
    <Input embedded placeholder={input['aria-label']} {...input} type="search" value={value} onValueChange={onValueChange} />
    {value && <IconTooltipButton size="clear" className={shibaSearchClearClasses} variant="ghost" iconOnly type="button" aria-label="Clear search" onClick={event => {
      const field = event.currentTarget.parentElement
      const search = field && field.querySelector<HTMLInputElement>('input')
      if (search) search.focus()
      onValueChange('')
    }}><CloseIcon size={14} aria-hidden="true" /></IconTooltipButton>}
  </div>
}
