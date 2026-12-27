import { useState, type ComponentProps } from 'react'
import { expect, fireEvent, waitFor } from 'storybook/test'
import { Button } from '../../src/components/ui/button'
import { Key } from '../../src/components/ui/aqua-key'
import { Toggle, ToggleIcon } from '../../src/components/ui/toggle'
import { AnalogButton } from '../../src/components/ui/analog-button'
import { AnalogSlider } from '../../src/components/ui/analog-slider'
import { Checkbox } from '../../src/components/ui/checkbox'
import { BrandMark } from '../../src/components/ui/brand-mark'
import { drag, type Check, type Sample } from './scenario'

export function View({ subject, state }: Sample) {
  const [pressed, change] = useState(state === 'Pressed' || state === 'Checked')
  const [level, setLevel] = useState(state === 'Maximum' ? 100 : state === 'Minimum' ? 0 : 50)
  const disabled = state === 'Disabled'
  const size = state === 'RailWide' ? 'rail-wide' : state === 'VideoTile' ? 'video-tile' : state.toLowerCase()
  const tone = state === 'Danger' ? 'danger' : undefined
  const onClick = () => {
    if (state === 'Busy') return new Promise<void>(() => {})
    change(!pressed)
  }
  const toggle = { disabled, pressed, onPressedChange: change }
  const mark = <BrandMark size="badge" />
  if (subject === 'AnalogSlider')
    return (
      <div>
        <AnalogSlider label="Volume" value={level} disabled={disabled} onChange={setLevel} />
        <output>{level}</output>
      </div>
    )
  if (subject === 'Checkbox')
    return (
      <Checkbox
        checked={pressed}
        onCheckedChange={(value) => change(value === true)}
        size={state === 'Row' ? 'row' : undefined}
        disabled={disabled}
      >
        Show clock
      </Checkbox>
    )
  return (
    <div className="flex justify-center">
      {subject === 'Button' ? (
        <Button
          disabled={disabled}
          onClick={onClick}
          tone={tone}
          aria-pressed={pressed}
          size={
            ['latch', 'display', 'hardware', 'row', 'instrument', 'settings', 'video', 'video-tile'].includes(size)
              ? (size as ComponentProps<typeof Button>['size'])
              : undefined
          }
          aria-label="Save"
        >
          {size.startsWith('video') ? mark : 'Save'}
        </Button>
      ) : subject === 'Key' ? (
        <Key
          primary={state === 'Primary'}
          disabled={disabled}
          onClick={onClick}
          aria-pressed={pressed}
          size={size === 'compact' || size === 'icon' || size === 'screening' ? size : 'regular'}
          aria-label="Save"
        >
          {size === 'icon' ? mark : 'Save'}
        </Key>
      ) : subject === 'AnalogButton' ? (
        <AnalogButton
          label="Power"
          light={tone ? 'amber' : 'blue'}
          {...toggle}
          tone={tone}
          size={size === 'window' || size === 'rail' || size === 'rail-wide' ? size : undefined}
        >
          {mark}
        </AnalogButton>
      ) : (
        <Toggle {...toggle} aria-label="Power">
          {subject === 'ToggleIcon' ? <ToggleIcon>{mark}</ToggleIcon> : 'Power'}
        </Toggle>
      )}
    </div>
  )
}

export const check: Check = async ({ args: { subject, state }, canvas, userEvent }) => {
  const slider = subject === 'AnalogSlider'
  const control = canvas.getByRole(slider ? 'slider' : subject === 'Checkbox' ? 'checkbox' : 'button')
  if (state === 'Disabled') {
    await expect(control.matches(':disabled,[aria-disabled=true]')).toBe(true)
    return
  }
  if (slider) {
    const { left, right } = control.getBoundingClientRect()
    const original = control.getAttribute('value')
    drag(control, left, right)
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('100'))
    control.focus()
    await userEvent.keyboard('{ArrowLeft}')
    await fireEvent.input(control, { target: { value: '99' } })
    await expect(canvas.getByRole('status')).toHaveTextContent('99')
    await fireEvent.input(control, { target: { value: original } })
    return
  }
  const attribute = subject === 'Checkbox' ? 'aria-checked' : 'aria-pressed'
  const initial = state === 'Checked' || state === 'Pressed'
  await userEvent.click(control)
  if (state === 'Busy') {
    await expect(control).toHaveAttribute('data-pending')
    return
  }
  const verify = async (value: boolean) => {
    if (control instanceof HTMLInputElement) await expect(control.checked).toBe(value)
    else await expect(control).toHaveAttribute(attribute, String(value))
  }
  await verify(!initial)
  control.focus()
  await expect(control).toHaveFocus()
  await userEvent.keyboard(' ')
  await verify(initial)
  if (state !== 'Focused') control.blur()
}
