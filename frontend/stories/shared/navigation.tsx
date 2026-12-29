import { expect, waitFor } from 'storybook/test'
import { Tabs, TabsTab, TabsPanel, TabsList } from '../../src/components/ui/tabs'
import { OsTooltip, OsTooltipRail } from '../../src/components/ui/os-tooltip'
import { Key } from '../../src/components/ui/aqua-key'
import type { Check, Sample } from './scenario'

const names = ['Rooms', 'Friends', 'Invites']
const index = (state: string) => ['First', 'Middle', 'Last'].indexOf(state)

export function View({ subject, state }: Sample) {
  if (subject === 'Tabs')
    return (
      <Tabs defaultValue={names[index(state)]}>
        <TabsList aria-label="Lounge">
          {names.map((name) => (
            <TabsTab key={name} value={name}>
              {name}
            </TabsTab>
          ))}
        </TabsList>
        {names.map((name) => (
          <TabsPanel key={name} value={name}>
            {name} list
          </TabsPanel>
        ))}
      </Tabs>
    )
  return (
    <OsTooltipRail placement={state === 'Edge' ? 'top' : 'bottom'}>
      <div className={state === 'Edge' ? 'flex justify-between' : 'flex justify-center gap-2'}>
        {names.map((name) => (
          <OsTooltip key={name} label={name.toUpperCase()}>
            <Key>{name}</Key>
          </OsTooltip>
        ))}
      </div>
    </OsTooltipRail>
  )
}

export const check: Check = async ({ args: { subject, state }, canvas, userEvent }) => {
  if (subject === 'Tabs') {
    const tabs = canvas.getAllByRole('tab')
    const first = index(state)
    tabs[first].focus()
    const step = first === 2 ? -1 : 1
    await userEvent.keyboard(step === 1 ? '{ArrowRight}' : '{ArrowLeft}')
    await waitFor(() => expect(tabs[first + step]).toHaveFocus())
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getAllByRole('tabpanel')).toHaveLength(1)
    await expect(canvas.getByRole('tabpanel')).toHaveTextContent(names[first + step])
    await userEvent.click(tabs[first])
    await expect(tabs[first]).toHaveAttribute('aria-selected', 'true')
  } else {
    const buttons = canvas.getAllByRole('button')
    await userEvent.hover(buttons[0])
    await expect(await canvas.findByRole('tooltip')).toHaveTextContent('ROOMS')
    await userEvent.hover(buttons[1])
    await expect(canvas.getByRole('tooltip')).toHaveTextContent('FRIENDS')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(canvas.queryByRole('tooltip')).toBeNull())
    if (state === 'Focus') {
      await userEvent.tab()
      await expect(buttons[0]).toHaveFocus()
    } else if (state !== 'Hidden') await userEvent.hover(buttons[2])
    if (state !== 'Hidden')
      await expect(await canvas.findByRole('tooltip')).toHaveTextContent(state === 'Focus' ? 'ROOMS' : 'INVITES')
  }
}
