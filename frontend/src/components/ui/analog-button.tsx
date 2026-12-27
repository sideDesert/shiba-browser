import { useHardwareSound } from '../../shared/audio/use-sound'
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { Button } from './button'
import { Toggle, ToggleIcon } from './toggle'

const analogButtonClasses = `analog-button grid flex-none place-items-stretch [grid-template:1fr_/_1fr] p-(--space-2) border-0
  text-[color:var(--handle-ink,var(--key-light))] cursor-pointer touch-manipulation
  focus-visible:[outline:2px_solid_currentColor] focus-visible:outline-offset-2 disabled:cursor-default`

const analogKeycapClasses = 'analog-keycap grid place-items-center pointer-events-none motion-reduce:transition-none'

export const buttonDimensions = { width: 36, height: 36 }

export type AnalogButtonState = Partial<typeof buttonDimensions> & Pick<ComponentProps<typeof Toggle>,
  'pressed' | 'defaultPressed' | 'onPressedChange' | 'disabled' | 'aria-expanded' | 'aria-controls'>

type AnalogButtonProps = AnalogButtonState & {
  size?: 'window' | 'rail' | 'rail-wide' | 'rail-menu'
  tone?: 'danger'
  onClick?: ComponentProps<typeof Button>['onClick']
  label: string
  light: 'amber' | 'blue'
  children: ReactNode
}

export function useHardwarePress(start: () => void, stop: () => void, capture = false, disabled = false) {
  const held = useRef<number | string | null>(null)
  function press(source: number | string) {
    if (disabled || held.current !== null) return
    held.current = source
    start()
  }
  function release(source = held.current) {
    if (source === null || held.current !== source) return
    held.current = null
    if (!disabled) stop()
  }
  const cancel = () => release()
  useEffect(() => {
    if (!capture) return
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      cancel()
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', cancel)
    }
  }, [capture])
  const up = (event: React.PointerEvent) => release(event.pointerId)
  return {
    onPointerDown(event: React.PointerEvent) {
      if (!event.isPrimary || event.button !== 0) return
      if (capture) event.currentTarget.setPointerCapture(event.pointerId)
      press(event.pointerId)
    },
    onPointerUp: up, onPointerCancel: up,
    ...(capture ? { onLostPointerCapture: up } : { onPointerLeave: up }),
    onKeyDown(event: React.KeyboardEvent) {
      if (event.key !== ' ' && event.key !== 'Enter') return
      if (capture) event.preventDefault()
      if (!event.repeat) press(event.key)
    },
    onKeyUp: (event: React.KeyboardEvent) => release(event.key),
    onBlur: cancel,
  }
}

export function useAnalogButtonSound(disabled = false) {
  const play = useHardwareSound()
  return useHardwarePress(() => play('latch'), () => play('release'), false, disabled)
}

export function AnalogButton({ label, light, children, width, height, size, tone, onClick, ...props }: AnalogButtonProps) {
  const events = useAnalogButtonSound(props.disabled)
  const dimensions = size === 'window' ? { width: 24, height: 24 }
    : size === 'rail-wide' ? { width: 120, height: buttonDimensions.height }
    : buttonDimensions
  const shared = {
    ...events,
    className: size === 'rail-menu' ? analogButtonClasses + ' relative pointer-coarse:after:absolute pointer-coarse:after:-inset-1' : analogButtonClasses,
    'aria-label': label,
    'data-light': light,
    'data-tone': tone,
    'data-key-size': size && 'window',
    'data-rail': size && size.startsWith('rail') || undefined,
    style: { width: width ?? dimensions.width, height: height ?? dimensions.height },
  }
  if (onClick) {
    return <Button {...shared} type="button" disabled={props.disabled}
      aria-expanded={props['aria-expanded']} aria-pressed={props.pressed} onClick={onClick}>
      <span className={analogKeycapClasses}>{children}</span>
    </Button>
  }
  return <Toggle {...shared} {...props}>
    <ToggleIcon className={analogKeycapClasses}>{children}</ToggleIcon>
  </Toggle>
}
