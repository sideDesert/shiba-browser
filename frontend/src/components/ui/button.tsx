import { settingsTarget } from './settings-target'
import { Button as SDKButton } from '@ui-sdk/react/button'
import type { ComponentProps } from 'react'

type ButtonProps = Omit<ComponentProps<typeof SDKButton>, 'className' | 'size'> & {
  variant?: 'secondary' | 'primary' | 'ghost' | 'overlay' | 'unstyled'
  size?: 'latch' | 'display' | 'hardware' | 'clear' | 'small' | 'row' | 'settings' | 'compact' | 'touch'
  iconOnly?: boolean
  tone?: 'danger'
  className?: string
}

const button = `shiba-button inline-flex flex-none items-center justify-center gap-(--space-6) border border-solid
  [box-shadow:none] text-(length:--text-xs) whitespace-nowrap cursor-pointer
  [&:is(:disabled,[data-disabled],[aria-disabled=true])]:opacity-55
  [&:is(:disabled,[data-disabled],[aria-disabled=true])]:cursor-default
  focus-visible:[outline:2px_solid_var(--focus-ring)] focus-visible:-outline-offset-2`

const variants = {
  secondary: 'border-(--rim) [background:var(--raised)] text-(--text) hover:[&:not(:disabled,[data-disabled],[aria-disabled=true])]:bg-(--chrome)',
  primary: 'border-transparent [background:var(--action-primary-fill)] text-(--action-primary-text) hover:[&:not(:disabled,[data-disabled],[aria-disabled=true])]:bg-(--action-primary-fill-hover)',
  ghost: 'border-transparent [background:transparent] hover:[&:not(:disabled,[data-disabled],[aria-disabled=true])]:bg-(--button-ghost-hover-background)',
  overlay: 'text-(--button-overlay-default-text) [background:var(--button-overlay-default-background)] border-(--button-overlay-default-border) hover:bg-(--button-overlay-hover-background)',
}

const display = `flex items-center justify-start gap-(--space-10) min-w-0 min-h-(--space-32) py-(--space-4) px-(--space-8)
  [background:transparent] border-0 text-inherit cursor-pointer text-left [box-shadow:none] rounded-xs
  [&:is(:hover,:focus-visible,[aria-pressed=true])]:text-(--screen-peak)
  [&:is(:hover,:focus-visible,[aria-pressed=true])]:[background:color-mix(in_srgb,var(--screen-phosphor)_10%,transparent)]
  focus-visible:[outline:1px_dotted_currentColor] focus-visible:-outline-offset-1 pointer-coarse:min-h-(--toolbar-touch-height)`

const latch = `screen-latch absolute inset-x-0 -bottom-(--space-8) w-full h-(--space-16) p-0 border-0
  [background:transparent] cursor-grab touch-none select-none outline-none active:cursor-grabbing
  before:absolute before:left-1/2 before:rounded-xs before:opacity-55 before:top-(--space-4) before:h-(--space-4) before:w-[64px]
  before:[transform:translateX(-50%)] before:[background:repeating-linear-gradient(90deg,var(--screen-reflection)_0_1px,var(--screen-bezel)_1px_3px)]
  focus-visible:before:[outline:1px_solid_var(--screen-phosphor)] [&:is(:hover,:active,:focus-visible)]:before:opacity-100
  pointer-coarse:[&::after]:[inset:0_0_calc(-1_*_var(--space-12))]`

const plainSizes = {
  hardware: 'appearance-none border-0 p-0 min-w-0 min-h-0 w-max h-max [background:transparent] outline-none [box-shadow:none] transform-none',
  display,
  touch: 'h-(--button-size) p-1.5',
  compact: 'h-[28px] py-0 px-(--space-12) [font:inherit]',
  clear: '',
  small: '',
  row: '',
  settings: 'h-auto p-0 [font:inherit] ' + settingsTarget,
  latch: '',
}

export function Button({ variant = 'secondary', size, iconOnly, tone, className, ...props }: ButtonProps) {
  const styled = variant !== 'unstyled'
  const classes = [
    styled && button,
    styled && variants[variant],
    styled && (iconOnly
      ? 'rounded-(--radius-full) size-[var(--button-size,28px)] p-0'
      : 'rounded-md [block-size:var(--button-size,32px)] px-(--space-9)'),
    variant === 'ghost' && (tone === 'danger'
      ? 'text-(--status-danger-text) hover:[&:not(:disabled,[data-disabled],[aria-disabled=true])]:text-(--button-danger-hover-text)'
      : 'text-[color:var(--button-ghost-default-text,var(--text))] hover:[&:not(:disabled,[data-disabled],[aria-disabled=true])]:text-(--button-ghost-hover-text)'),
    iconOnly && 'shiba-icon-button',
    iconOnly && size === 'compact' && 'pointer-coarse:min-w-[44px]',
    styled && size === 'small' && '[--button-size:24px]',
    styled && size === 'compact' && '[--button-size:28px] pointer-coarse:min-h-[44px]',
    styled && !size && 'handheld:[--button-size:44px]',
    styled && !size && !iconOnly && 'handheld:text-sm',
    size === 'touch' && '[--button-size:44px]',
    size === 'row' && 'h-auto p-0 [font:inherit]',
    size === 'latch' && latch,
    !styled && size && plainSizes[size],
    className,
  ]
  return <SDKButton data-variant={variant} data-size={size} data-tone={tone} className={classes.filter(Boolean).join(' ')} {...props} />
}
