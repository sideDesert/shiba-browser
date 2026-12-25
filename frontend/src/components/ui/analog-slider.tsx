import { useRef } from 'react'
import type { SliderSound } from '../../shared/audio/rain-garden'
import { useHardwareSound } from '../../shared/audio/use-sound'
import { Input } from './input'

const analogSliderClasses = `analog-slider relative inline-flex w-[165px] h-[36px] min-w-[72px] align-middle [&_input]:relative
  [&_input]:z-1 [&_input]:appearance-none [&_input]:w-full [&_input]:m-0
  [&_input]:[padding:var(--space-4)_0_0] [&_input]:border-0 [&_input]:[background:transparent]
  [&_input]:cursor-grab [&_input]:touch-none [&_input:focus-visible]:[outline:2px_solid_var(--focus-ring)]
  [&_input:focus-visible]:outline-offset-1 [&_input:focus-visible]:rounded-sm
  [&_input:enabled:active]:cursor-grabbing [&_input:disabled]:cursor-not-allowed [&_input:disabled]:opacity-50`

export type AnalogSliderProps = {
  label: string
  sound?: SliderSound
  value?: number
  defaultValue?: number
  onChange?: (value: number) => void
  disabled?: boolean
}

// Native range dragging otherwise takes over after the browser's touch threshold.
function suppressNativeTouch(input: HTMLInputElement | null) {
  if (!input) return
  const prevent = (event: TouchEvent) => event.preventDefault()
  input.addEventListener('touchstart', prevent, { passive: false })
  return () => input.removeEventListener('touchstart', prevent)
}

export function AnalogSlider({ label, sound = 'steel', value, defaultValue, onChange, disabled }: AnalogSliderProps) {
  const play = useHardwareSound()
  const lastTick = useRef(-Infinity)
  const drag = useRef<{ id: number; left: number; travel: number } | null>(null)
  function change(next: number, time: number) {
    onChange?.(next)
    if (time - lastTick.current >= 50) {
      play(sound, next)
      lastTick.current = time
    }
  }
  function slide(event: React.PointerEvent<HTMLInputElement>) {
    const grip = drag.current
    if (!grip || grip.id !== event.pointerId || disabled) return
    const input = event.currentTarget
    const next = Math.max(0, Math.min(100, Math.round(100 * (event.clientX - grip.left) / grip.travel)))
    if (next === input.valueAsNumber) return
    if (value === undefined) input.valueAsNumber = next
    change(next, event.timeStamp)
  }
  return <span className={analogSliderClasses}>
    <Input kind="range" ref={suppressNativeTouch} min={0} max={100} aria-label={label} disabled={disabled}
      value={value} defaultValue={value === undefined ? defaultValue : undefined}
      onPointerDown={event => {
        if (disabled || !event.isPrimary || event.pointerType !== 'touch') return
        event.preventDefault()
        const input = event.currentTarget
        input.focus({ preventScroll: true })
        input.setPointerCapture(event.pointerId)
        const box = input.getBoundingClientRect()
        const thumb = parseFloat(getComputedStyle(input).getPropertyValue('--thumb-width'))
        const travel = box.width - thumb
        const start = box.left + thumb / 2
        const offset = event.clientX - (start + input.valueAsNumber * travel / 100)
        drag.current = { id: event.pointerId, travel, left: start + (Math.abs(offset) <= thumb / 2 ? offset : 0) }
        slide(event)
      }}
      onPointerMove={slide}
      onPointerUp={slide}
      onLostPointerCapture={event => {
        if (drag.current?.id === event.pointerId) drag.current = null
      }}
      onChange={event => change(event.currentTarget.valueAsNumber, event.timeStamp)} />
  </span>
}
