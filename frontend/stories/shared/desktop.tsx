import { useState } from 'react'
import { expect, waitFor } from 'storybook/test'
import { AppBase } from '../../src/components/ui/app-base'
import { BrandMark } from '../../src/components/ui/brand-mark'
import { Window } from '../../src/components/ui/window'
import { OsTooltipRail, OsTooltip } from '../../src/components/ui/os-tooltip'
import { Key } from '../../src/components/ui/aqua-key'
import { drag, type Sample, type Check } from './scenario'

export function View({ subject, state }: Sample) {
  const [mode, change] = useState(state)
  if (subject === 'AppBase')
    return (
      <OsTooltipRail>
        <OsTooltip label="Radio">
          <AppBase
            label="Radio"
            running={mode !== 'Closed'}
            pressed={mode === 'Active'}
            onPressedChange={(active) => change(active ? 'Active' : 'Minimized')}
          >
            <BrandMark size="large" />
          </AppBase>
        </OsTooltip>
      </OsTooltipRail>
    )
  return (
    <>
      {(mode === 'Hidden' || mode === 'Closed') && (
        <Key onClick={() => change('Active')}>{mode === 'Hidden' ? 'Restore' : 'Reopen'}</Key>
      )}
      <Window
        title="Radio"
        active={mode !== 'Inactive'}
        maximized={mode === 'Maximized'}
        hidden={mode === 'Hidden' || mode === 'Closed'}
        zIndex={1}
        variant="hibari"
        onFocus={() => change('Active')}
        onClose={() => change('Closed')}
        onMaximize={() => change(mode === 'Maximized' ? 'Active' : 'Maximized')}
        onMinimize={() => change('Hidden')}
      >
        SHIBA FM
      </Window>
    </>
  )
}

export const check: Check = async ({ args: { subject, state }, canvas, canvasElement, userEvent }) => {
  const button = (name: string) => canvas.getByRole('button', { name })
  if (subject === 'AppBase') {
    const target = button('Radio')
    const active = state === 'Active'
    await userEvent.hover(target)
    await expect(await canvas.findByRole('tooltip')).toHaveTextContent('Radio')
    await expect(target).toHaveAttribute('data-running', String(state !== 'Closed'))
    if (state === 'Closed') {
      await userEvent.unhover(target)
      return
    }
    await userEvent.click(target)
    await expect(target).toHaveAttribute('aria-pressed', String(!active))
    target.focus()
    await userEvent.keyboard(' ')
    await expect(target).toHaveAttribute('aria-pressed', String(active))
    return
  }
  const frame = canvasElement.querySelector<HTMLElement>('.desk-window')!
  if (state === 'Hidden') {
    await expect(frame).not.toBeVisible()
    await userEvent.click(button('Restore'))
    await expect(frame).toBeVisible()
    await userEvent.click(button('Minimize Radio'))
    return
  }
  const title = canvas.getByLabelText('Radio window title bar')
  if (state === 'Maximized') {
    await userEvent.click(button('Restore Radio'))
    await expect(frame).toHaveAttribute('data-zoom', 'false')
    await userEvent.click(button('Maximize Radio'))
    return
  }
  if (state === 'Inactive') {
    await expect(frame).toHaveAttribute('data-focused', 'false')
    return
  }
  title.focus()
  await expect(frame).toHaveAttribute('data-focused', 'true')
  const before = frame.offsetLeft
  drag(title, before + 100, before + 112)
  await waitFor(() => expect(frame.offsetLeft).toBeGreaterThan(before))
  const grip = canvas.getByLabelText('Resize Radio from bottom right')
  const width = frame.offsetWidth
  grip.focus()
  await userEvent.keyboard('{ArrowLeft}')
  await waitFor(() => expect(frame.offsetWidth).toBeLessThan(width))
  await userEvent.dblClick(title)
  await expect(frame).toHaveAttribute('data-zoom', 'true')
  await userEvent.click(button('Restore Radio'))
  await userEvent.click(button('Minimize Radio'))
  await expect(frame).not.toBeVisible()
  await userEvent.click(button('Restore'))
  await userEvent.click(button('Close Radio'))
  await userEvent.click(button('Reopen'))
  await expect(frame).toBeVisible()
}
