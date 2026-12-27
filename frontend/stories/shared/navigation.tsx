import { useState } from 'react'
import { expect, waitFor } from 'storybook/test'
import { Dialog, DialogContent, DialogTitle } from '../../src/components/ui/dialog'
import { Tabs, TabsTab, TabsPanel, TabsList } from '../../src/components/ui/tabs'
import { OsTooltip, OsTooltipRail } from '../../src/components/ui/os-tooltip'
import { Key } from '../../src/components/ui/aqua-key'
import type { Check, Sample } from './scenario'

const names = ['Rooms', 'Friends', 'Invites']
const index = (state: string) => ['First', 'Middle', 'Last'].indexOf(state)

export function View({ subject, state }: Sample) {
  const [open, setOpen] = useState(false)
  if (subject.startsWith('Tabs'))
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
  if (subject.startsWith('Dialog'))
    return (
      <>
        <Key onClick={() => setOpen(true)}>Open invite</Key>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="fixed inset-0 m-auto grid h-fit max-h-64 max-w-xs gap-3 overflow-auto rounded-md bg-(--raised) p-4">
            <DialogTitle>Room invite</DialogTitle>
            <p>{'Join Mira in the lounge. '.repeat(state === 'Overflow' ? 100 : 1)}</p>
            <Key onClick={() => setOpen(false)}>Done</Key>
          </DialogContent>
        </Dialog>
      </>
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
  if (subject.startsWith('Tabs')) {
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
  } else if (subject.startsWith('Dialog')) {
    const button = canvas.getByRole('button', { name: 'Open invite' })
    button.focus()
    await userEvent.click(button)
    const modal = await canvas.findByRole('dialog', { name: 'Room invite' })
    await userEvent.tab()
    await waitFor(() => expect(modal.contains(document.activeElement)).toBe(true))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(button).toHaveFocus())
    if (state !== 'Closed') {
      await userEvent.click(button)
      const reopened = await canvas.findByRole('dialog')
      if (state === 'Overflow') await expect(reopened.scrollHeight).toBeGreaterThan(reopened.clientHeight)
    }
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
