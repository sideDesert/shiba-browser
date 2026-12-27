import { useState } from 'react'
import { expect, fireEvent, fn, userEvent } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Rig, RotarySelector } from '../../src/application/service/rig'
import { rig } from '../../src/application/service/service-classes'
import { useSettings } from '../../src/application/service/use-settings'
import { Bay, controls, prefix, resetSettings, screen } from './fixture'

export default { title: 'SHIBA II/Settings/Navigation', beforeEach: resetSettings } satisfies Meta
const returned = fn()
function Assembly({ mode }: { mode: string }) {
  const state = useSettings(undefined, prefix)
  return (
    <Rig
      state={state}
      active={mode === 'active'}
      powered={mode !== 'off'}
      moving={mode === 'moving'}
      onReturn={returned}
    />
  )
}
function assembly(mode: string): StoryObj {
  return {
    render: () => (
      <Bay>
        <Assembly mode={mode} />
      </Bay>
    ),
    play: async ({ canvasElement }) => {
      const { click, button, tab, getByRole } = controls(canvasElement)
      if (mode !== 'active') {
        await expect(button('Return to desktop')).toHaveAttribute('inert')
        await expect(button('Dial 02 Account')).toHaveAttribute('inert')
        return
      }
      await click('Dial 02 Account')
      await expect(tab('Account')).toHaveAttribute('aria-selected', 'true')
      await userEvent.keyboard('{ArrowRight}')
      await expect(getByRole('slider')).toHaveAttribute('aria-valuetext', 'About')
      await expect(tab('About')).toHaveFocus()
      await click('Return to desktop')
      await expect(returned).toHaveBeenCalledOnce()
    },
  }
}
export const RigActive = assembly('active')
export const RigOff = assembly('off')
export const RigMoving = assembly('moving')
export const RigInert = assembly('inert')

function Selector() {
  const [index, select] = useState(0)
  return (
    <Bay>
      <div className={rig}>
        <aside className="inset-[30%] grid">
          <RotarySelector active index={index} select={select} />
        </aside>
      </div>
    </Bay>
  )
}
export const RotarySelectorActive: StoryObj = {
  render: () => <Selector />,
  play: async ({ canvasElement }) => {
    const { click, getByRole } = controls(canvasElement)
    for (const [index, name] of ['System', 'About', 'Account', 'Appearance'].entries()) {
      await click('Dial 0' + (4 - index) + ' ' + name)
      await expect(getByRole('slider')).toHaveAttribute('aria-valuetext', name)
    }
  },
}
export const SettingsScreenActive = screen({}, async ({ canvasElement }) => {
  const { tab, button, click } = controls(canvasElement)
  await userEvent.click(tab('Appearance'))
  await userEvent.keyboard('{ArrowDown}{ArrowDown}')
  await expect(button('Display')).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  await expect(button('brightness: 100%')).toHaveFocus()
  await userEvent.keyboard('{ArrowRight}')
  await expect(button('brightness: 125%')).toHaveFocus()
  await click('Back')
  await expect(button('Display')).toHaveFocus()
})
export const SettingsScreenInert = screen({ inert: true }, async ({ canvasElement }) => {
  const { tab } = controls(canvasElement)
  tab('System').focus()
  await expect(tab('System')).not.toHaveFocus()
  await expect(tab('Appearance')).toHaveAttribute('aria-selected', 'true')
})

export const RotarySelectorDrag: StoryObj = {
  render: () => <Selector />,
  play: async ({ canvasElement }) => {
    const wheel = canvasElement.querySelector<HTMLElement>('.rig-wheel')!
    const { left, top, width, height } = wheel.getBoundingClientRect()
    const point = (angle: number) => ({
      pointerId: 4,
      isPrimary: true,
      button: 0,
      clientX: left + width / 2 + 48 * Math.sin(angle),
      clientY: top + height / 2 - 48 * Math.cos(angle),
    })
    wheel.setPointerCapture = fn()
    try {
      await fireEvent.pointerDown(wheel, point(0))
      await fireEvent.pointerMove(wheel, point(0.25))
      await fireEvent.pointerMove(wheel, point(0.6))
      await expect(wheel.querySelector('.knurl')).toHaveAttribute('data-dragging')
      await fireEvent.pointerUp(wheel, point(0.6))
      await expect(controls(canvasElement).getByRole('slider')).toHaveAttribute('aria-valuetext', 'Account')
    } finally {
      Reflect.deleteProperty(wheel, 'setPointerCapture')
    }
  },
}
