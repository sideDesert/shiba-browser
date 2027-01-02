import { settingsTarget } from './settings-target'
import { Button as SDKButton } from '@ui-sdk/react/button'
import { Children, isValidElement, type ComponentProps, type ReactNode } from 'react'
import { GlyphText } from './glyph-text'

type ButtonProps = Omit<ComponentProps<typeof SDKButton>, 'className' | 'size'> & {
  size?: 'chapter' | 'latch' | 'display' | 'hardware' | 'row' | 'instrument' | 'settings' | 'video' | 'video-tile'
  reserveLabel?: string
  tone?: 'danger'
  className?: string
}

const videoButton = `shiba-icon-button inline-flex flex-none items-center justify-center rounded-(--radius-full)
  border border-solid border-(--button-overlay-default-border) text-(--button-overlay-default-text) p-0 cursor-pointer
  [background:var(--button-overlay-default-background)]
  shadow-[inset_0_1px_1px_var(--window-glint)] disabled:opacity-55 disabled:cursor-default
  motion-safe:transition-[background-color,border-color,box-shadow,filter] duration-150
  enabled:hover:[&:not([aria-pressed=true],[aria-expanded=true])]:bg-(--button-overlay-hover-background)
  enabled:hover:border-(--button-overlay-default-text) enabled:hover:[&:not([data-tone=danger])]:brightness-125
  enabled:hover:[box-shadow:inset_0_1px_2px_var(--window-glint),0_0_0_2px_var(--button-overlay-default-border)]
  enabled:active:[box-shadow:inset_0_2px_4px_var(--tomoshibi-bezel)]
  data-[tone=danger]:border-(--hardware-red-edge)
  data-[tone=danger]:[background:linear-gradient(var(--hardware-red-edge),var(--hardware-red-stripe)_28%,var(--hardware-red-shade))]
  [&:is([aria-pressed=true],[aria-expanded=true])]:[background:linear-gradient(var(--window-glint),transparent_55%),var(--signal-blue)]
  [&:is([aria-pressed=true],[aria-expanded=true])]:text-(--tomoshibi-bezel)
  [&:is([aria-pressed=true],[aria-expanded=true])]:border-(--signal-blue)
  [&[data-mic=true][aria-pressed=true]]:[background:linear-gradient(var(--window-glint),transparent_55%),var(--button-mic-live)]
  [&[data-mic=true][aria-pressed=true]]:border-(--button-mic-live)
  [&[data-camera=true][aria-pressed=true]]:[background:linear-gradient(var(--window-glint),transparent_55%),var(--lounge-primary-default)]
  [&[data-camera=true][aria-pressed=true]]:border-(--lounge-primary-default)
  [&[data-camera=true][aria-pressed=true]]:text-(--lounge-video-ink)
  [&[data-sharing=true][aria-pressed=true]]:[background:linear-gradient(var(--lounge-gold-light),var(--lounge-gold))]
  [&[data-sharing=true][aria-pressed=true]]:border-(--lounge-gold-light)
  [&[data-sharing=true][aria-pressed=true]]:[box-shadow:0_0_8px_var(--lounge-gold-edge)]
  focus-visible:[outline:2px_solid_var(--button-overlay-default-text)] focus-visible:outline-offset-2`

const display = `flex items-center gap-(--space-10) min-w-0 min-h-(--space-32) py-(--space-4)
  [background:transparent] border-0 text-inherit cursor-pointer text-left [box-shadow:none] rounded-xs
  [&:is(:hover,:focus-visible,[aria-pressed=true])]:text-(--screen-peak)
  pointer-coarse:min-h-(--toolbar-touch-height) focus-visible:outline-none
  [&>.display-label]:relative [&>.display-label]:min-w-0 [&>.display-label]:before:absolute
  [&>.display-label]:before:rounded-xs [&>.display-label]:before:-inset-y-(--space-5)
  [&>.display-label]:before:-inset-x-[min(0.7cqw,var(--space-6))]
  enabled:hover:[&>.display-label]:before:[background:color-mix(in_srgb,var(--screen-phosphor)_10%,transparent)]
  focus-visible:[&>.display-label]:before:[outline:1px_dotted_currentColor]`

const latch = `screen-latch absolute inset-x-0 -bottom-(--space-8) w-full h-(--space-16) p-0 border-0
  [background:transparent] cursor-grab touch-none select-none outline-none active:cursor-grabbing
  before:absolute before:left-1/2 before:rounded-xs before:opacity-55 before:top-(--space-4) before:h-(--space-4) before:w-[64px]
  before:[transform:translateX(-50%)] before:[background:repeating-linear-gradient(90deg,var(--screen-reflection)_0_1px,var(--screen-bezel)_1px_3px)]
  focus-visible:before:[outline:1px_solid_var(--screen-phosphor)] [&:is(:hover,:active,:focus-visible)]:before:opacity-100
  pointer-coarse:[&::after]:[inset:0_0_calc(-1_*_var(--space-12))]
  pointer-coarse:[.hibari-startup:has(.aqua-window:not([hidden]))_&[aria-expanded=false]::after]:-bottom-1.5`

const touchArea = `pointer-coarse:after:absolute pointer-coarse:after:size-11
  pointer-coarse:after:top-1/2 pointer-coarse:after:left-1/2 pointer-coarse:after:-translate-1/2`

const sizes = {
  chapter: display + ' px-0 justify-center',
  hardware: `appearance-none border-0 p-0 min-w-0 min-h-0 w-max h-max [background:transparent] outline-none [box-shadow:none] transform-none
    pointer-coarse:[.capacitor_&]:min-w-11 pointer-coarse:[.capacitor_&]:min-h-11 pointer-coarse:[.capacitor_&]:items-center
    pointer-coarse:[.capacitor_&]:-ml-2.5 pointer-coarse:[.capacitor_&]:pl-2.5 pointer-coarse:[.capacitor_&]:rounded-none
    pointer-coarse:[.capacitor_&]:before:hidden pointer-coarse:[.capacitor_&]:z-1`,
  display: display + ' px-(--space-8)',
  latch,
  row: 'h-auto p-0 [font:inherit] pointer-coarse:[.aq-sheet_&]:min-h-(--toolbar-touch-height)! pointer-coarse:[&:has(>.aq-row)]:text-(length:--text-base) pointer-coarse:[&:has(>.aq-row)]:leading-[1.2] pointer-coarse:[.aq-unit_&]:min-h-11 pointer-coarse:[.aq-unit_&]:min-w-11',
  instrument: 'h-auto p-0 [font:inherit] ' + touchArea,
  settings: 'h-auto p-0 [font:inherit] ' + settingsTarget,
  video: videoButton + ' relative size-[28px] handheld:size-11 ' + touchArea +
    ' camera-action:pointer-fine:z-4 camera-action:disabled:z-4 camera-action:disabled:after:pointer-events-none' +
    ' camera-action:pointer-coarse:before:absolute camera-action:pointer-coarse:before:-inset-px' +
    ' camera-action:pointer-coarse:before:rounded-[inherit] camera-action:pointer-coarse:before:z-4' +
    ' handheld:pointer-coarse:after:-inset-px handheld:pointer-coarse:after:size-auto handheld:pointer-coarse:after:translate-none',
  'video-tile': videoButton + ' relative size-(--space-24) ' + touchArea,
}

function displayLabel(text: string, pressed: ButtonProps['aria-pressed'], compact = false) {
  if (pressed == null) return text
  const gap = compact ? '' : ' '
  const selected = pressed === true || pressed === 'true'
  return (selected ? '[' : ' ') + gap + text + gap + (selected ? ']' : ' ')
}

export function Button({ size, tone, className, children, reserveLabel, ...props }: ButtonProps) {
  const pressed = props['aria-pressed']
  const renderLabels = (nodes: ReactNode) => Children.map(nodes, child => {
    const glyph = isValidElement<ComponentProps<typeof GlyphText>>(child) && child.type === GlyphText
    const text = glyph ? child.props.children : child
    if (typeof text !== 'string') return child
    if (size === 'chapter') return <>
      <span className="display-label hidden @lg:flex [--pitch:min(2px,0.31cqw)]">
        <GlyphText>{displayLabel(text.toUpperCase(), pressed)}</GlyphText>
      </span>
      <span className="display-label flex @lg:hidden [--pitch:min(1.5px,0.35cqw)]">
        <GlyphText>{displayLabel(text, pressed, true)}</GlyphText>
      </span>
    </>
    return <span className="display-label grid place-items-center [&>*]:col-start-1 [&>*]:row-start-1">
      {reserveLabel && <span aria-hidden="true" className="invisible flex"><GlyphText>{displayLabel(reserveLabel, pressed)}</GlyphText></span>}
      <GlyphText {...(glyph ? child.props : {})}>{displayLabel(text, pressed)}</GlyphText>
    </span>
  })
  const content: ButtonProps['children'] = size !== 'chapter' && size !== 'display' ? children
    : typeof children === 'function' ? state => renderLabels(children(state)) : renderLabels(children)
  return <SDKButton data-size={size} data-tone={tone}
    className={[size && sizes[size], className].filter(Boolean).join(' ')} {...props}>{content}</SDKButton>
}
