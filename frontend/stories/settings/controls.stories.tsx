import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent } from 'storybook/test'
import { useState } from 'react'
import {
  ActionLabel,
  MenuRow,
  SelectionLabel,
  ServiceKey,
  ServiceMenu,
  Stepper,
} from '../../src/application/service/selection-label'
import { ScreenMessage } from '../../src/application/service/screen-message'
import { Plate } from '../../src/application/service/about'
import { settingsList } from '../../src/application/service/service-classes'
import { controls, resetSettings, screen, Tube } from './fixture'

export default { title: 'SHIBA II/Settings/Controls', beforeEach: resetSettings } satisfies Meta
function Rows({ numbered }: { numbered: boolean }) {
  const [selected, select] = useState(0)
  const [enabled, toggle] = useState([true, false])
  return (
    <ServiceMenu title="System">
      <div className={settingsList}>
        {['Startup chime', 'Dial clicks'].map((label, index) => (
          <MenuRow
            key={label}
            label={label}
            number={numbered ? '0' + (index + 1) : undefined}
            selected={selected === index}
            enabled={enabled[index]}
            focus={() => select(index)}
            run={() => toggle(enabled.map((value, i) => (index === i ? !value : value)))}
          />
        ))}
      </div>
    </ServiceMenu>
  )
}
function menu(numbered: boolean) {
  return screen({ children: <Rows numbered={numbered} /> }, async ({ canvasElement }) => {
    const { button, click } = controls(canvasElement)
    await click('Dial clicks')
    await expect(button('Dial clicks')).toHaveAttribute('aria-pressed', 'true')
    await expect(button('Dial clicks')).toHaveAttribute('data-current', 'true')
    await expect(button('Startup chime')).toHaveAttribute('data-current', 'false')
    await expect(button('Dial clicks').querySelector('.glyph-text')).toHaveAttribute('data-emphasis', 'peak')
  })
}
export const ServiceMenuRows = menu(false)
export const MenuRowNumbered = menu(true)
export const SelectionLabels = {
  render: () => (
    <Tube>
      <SelectionLabel selected>System</SelectionLabel>
      <SelectionLabel selected={false}>Account</SelectionLabel>
    </Tube>
  ),
}
export const ActionLabels = {
  render: () => (
    <Tube>
      <ActionLabel peak>SAVE</ActionLabel>
      <ActionLabel>STAY</ActionLabel>
    </Tube>
  ),
}
function Key() {
  const [pressed, press] = useState(false)
  return (
    <>
      <ServiceKey aria-pressed={pressed} onClick={() => press(!pressed)}>
        PLAY
      </ServiceKey>
      <ServiceKey disabled>STOP</ServiceKey>
    </>
  )
}
export const ServiceKeys = screen({ children: <Key /> }, async ({ canvasElement }) => {
  const { click, button } = controls(canvasElement)
  await click('PLAY')
  await expect(button('PLAY')).toHaveAttribute('aria-pressed', 'true')
  await expect(button('STOP')).toBeDisabled()
})
function Pages() {
  const [index, select] = useState(0)
  return (
    <div className="manual-pager flex items-center gap-[2cqw]">
      <Stepper field="page" change={(step) => select((index + step + 4) % 4)}>
        <SelectionLabel selected>{String(index + 1)}</SelectionLabel>
      </Stepper>
    </div>
  )
}
export const StepperBoundaries = screen({ children: <Pages /> }, async ({ canvasElement }) => {
  const { click } = controls(canvasElement)
  await click('Previous page')
  await expect(canvasElement).toHaveTextContent('[ 4 ]')
  await click('Next page')
  await expect(canvasElement).toHaveTextContent('[ 1 ]')
})
function message(alert: boolean) {
  const text = alert ? 'Cannot read image' : 'Saved'
  return screen({ children: <ScreenMessage alert={alert}>{text}</ScreenMessage> }, async ({ canvasElement }) => {
    await expect(controls(canvasElement).getByRole(alert ? 'alert' : 'status')).toHaveAccessibleName(text)
  })
}
export const ScreenMessageAlert = message(true)
export const ScreenMessageInformation = message(false)
export const About = screen({ tab: 2 }, async ({ canvasElement }) => {
  const { click, button } = controls(canvasElement)
  await click('Shiba II household manual')
  await expect(button('Next page')).toBeEnabled()
  await click('Back')
  await expect(button('Shiba II household manual')).toBeVisible()
})
function plate(index: number): StoryObj {
  return {
    render: () => (
      <Tube>
        <div className="service-about w-[40cqw]">
          <Plate index={index} />
        </div>
      </Tube>
    ),
  }
}
export const PlateShibaII = plate(0)
export const PlateStoneCare = plate(1)
export const PlateWarrantyCard = plate(2)
export const PlateFactoryDog = plate(3)
function page(index: number) {
  return screen({ tab: 2, section: 0 }, async ({ canvasElement }) => {
    const { click, getByText } = controls(canvasElement)
    await click('Previous page')
    await expect(getByText('FACTORY DOG')).toBeInTheDocument()
    await userEvent.keyboard('{ArrowRight}')
    for (let i = 0; i < index; i++) await click('Next page')
    await expect(getByText('0' + (index + 1) + ' / 04')).toBeInTheDocument()
  })
}
export const ManualPager = page(0)
export const StoneCare = page(1)
export const WarrantyCard = page(2)
export const FactoryDog = page(3)
