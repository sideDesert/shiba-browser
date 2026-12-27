import { useState } from 'react'
import type { StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor } from 'storybook/test'
import { Key } from '../../src/components/ui/aqua-key'
import * as S from '../../src/application/lounge/aqua/sheets'
import { Reveal as Transition } from '../../src/application/lounge/aqua/reveal'
import { aqua } from '../../src/application/lounge/aqua/styles'
import { parts } from './fixture'

export default { title: 'SHIBA II/Lounge/Sheets', ...parts }
function DialogExample() {
  const [open, set] = useState(true)
  return (
    <>
      <S.PrepareSheet opened={open} />
      <Key onClick={() => set(true)}>Open rooms</Key>
      <Transition className={aqua.dialogMount}>
        {open && (
          <S.Sheet title="Rooms" close={() => set(false)}>
            {(matches) =>
              matches('Film Club') ? (
                <S.SheetLink icon="film" open={() => set(false)}>
                  Film Club
                </S.SheetLink>
              ) : (
                <S.SheetEmpty icon="film">No rooms found</S.SheetEmpty>
              )
            }
          </S.Sheet>
        )}
      </Transition>
    </>
  )
}
export const Sheet: StoryObj = {
  render: () => <DialogExample />,
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText('Search rooms')
    await userEvent.type(input, 'missing')
    await expect(canvas.getByText('No rooms found')).toBeVisible()
    await userEvent.clear(input)
    await expect(canvas.getByText('Film Club')).toBeVisible()
  },
}
export const Reveal: StoryObj = {
  render: () => <DialogExample />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Done'))
    await userEvent.click(await canvas.findByRole('button', { name: 'Open rooms' }))
    await waitFor(() => expect(canvas.getByRole('dialog')).toBeVisible())
  },
}
export const PrepareSheet = () => <DialogExample />
function Search() {
  const [value, set] = useState('')
  return <S.SheetSearch label="Search friends" value={value} change={set} />
}
export const SheetSearch: StoryObj = {
  render: () => <Search />,
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByLabelText('Search friends')
    await userEvent.type(field, 'Maya')
    await expect(field).toHaveValue('Maya')
  },
}
export const SheetSection = () => (
  <S.SheetSection title="Members" detail="3 online">
    Film Club
  </S.SheetSection>
)
export const SheetEmpty = () => (
  <S.SheetEmpty icon="mail" hint="New invitations appear here.">
    No invites
  </S.SheetEmpty>
)
const act = fn()
function click(render: () => React.ReactElement, label: string): StoryObj {
  return {
    render,
    beforeEach: () => {
      act.mockClear()
    },
    play: async ({ canvas, userEvent }) => {
      await userEvent.click(canvas.getByText(label))
      await expect(act).toHaveBeenCalledTimes(1)
    },
  }
}
export const SheetActions = click(
  () => (
    <S.SheetActions>
      <Key onClick={act}>Cancel</Key>
      <Key primary onClick={act}>
        Save
      </Key>
    </S.SheetActions>
  ),
  'Save'
)
export const SheetLink = click(
  () => (
    <S.SheetLink icon="star" open={act}>
      My icon
    </S.SheetLink>
  ),
  'My icon'
)
export const DangerAction = click(() => <S.DangerAction onClick={act}>Remove</S.DangerAction>, 'Remove')
export const SheetConfirm = click(
  () => (
    <S.SheetConfirm busy={false} label="Leave" cancel={fn()} confirm={act}>
      Leave Film Club?
    </S.SheetConfirm>
  ),
  'Leave'
)
export const Pending: StoryObj = {
  render: () => (
    <S.SheetConfirm busy standalone label="Leave" cancel={fn()} confirm={fn()}>
      Leave Film Club?
    </S.SheetConfirm>
  ),
  play: async ({ canvas }) => {
    for (const button of canvas.getAllByRole('button')) await expect(button).toBeDisabled()
  },
}
