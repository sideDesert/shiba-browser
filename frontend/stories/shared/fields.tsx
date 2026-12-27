import { useRef, useState } from 'react'
import { expect, fireEvent, waitFor } from 'storybook/test'
import { Field, Label } from '../../src/components/ui/field'
import { Input } from '../../src/components/ui/input'
import { GlyphInput } from '../../src/components/ui/glyph-input'
import { GlyphScreen } from '../../src/components/ui/glyph-screen'
import { Key } from '../../src/components/ui/aqua-key'
import { PhotoInput, PictureFile } from '../../src/components/ui/photo-input'
import type { Check, Sample } from './scenario'

function Picker({ subject, state }: Sample) {
  const ref = useRef<HTMLInputElement>(null)
  const [status, report] = useState(state === 'Busy' ? 'Uploading' : 'No file')
  const [count, increment] = useState(0)
  function accept(file?: File) {
    report(file ? file.name : 'No file')
    if (file) increment((n) => n + 1)
  }
  return (
    <>
      {subject === 'PhotoInput' ? (
        <PhotoInput label="Picture" disabled={state === 'Busy'} onFileChange={accept} onInvalidFile={report} />
      ) : (
        <>
          <Key
            disabled={state === 'Busy'}
            onClick={() => {
              if (ref.current) ref.current.click()
            }}
          >
            Choose picture
          </Key>
          <PictureFile ref={ref} label="Picture" notify={report} onFile={async (file) => accept(file)} />
        </>
      )}
      <output data-count={count}>{status}</output>
    </>
  )
}

export function View(props: Sample) {
  const { subject, state, text } = props
  if (subject === 'PhotoInput' || subject === 'PictureFile') return <Picker {...props} />
  const attributes = {
    defaultValue: text,
    maxLength: 48,
    disabled: state === 'Disabled',
    'aria-invalid': state === 'Invalid',
  }
  if (subject === 'GlyphInput')
    return (
      <GlyphScreen>
        <GlyphInput {...attributes} aria-label="Name" />
      </GlyphScreen>
    )
  if (subject === 'Label')
    return (
      <Label>
        Name
        <Input {...attributes} />
      </Label>
    )
  return (
    <Field label="Name">
      <Input {...attributes} />
    </Field>
  )
}

export const check: Check = async ({ args: { subject, state, text }, canvas, userEvent }) => {
  if (subject === 'PhotoInput' || subject === 'PictureFile') {
    const input = canvas.getByLabelText('Picture') as HTMLInputElement
    const status = canvas.getByRole('status')
    if (state === 'Busy')
      return void (await expect(subject === 'PhotoInput' ? input : canvas.getByRole('button')).toBeDisabled())
    if (state === 'Cancelled') await fireEvent(input, new Event('cancel', { bubbles: true }))
    if (state === 'Cancelled' || state === 'Empty')
      return void (await expect(status).toHaveAttribute('data-count', '0'))
    const file = new File(['portrait'], 'Mira.png', { type: state === 'Rejected' ? 'text/plain' : 'image/png' })
    async function select() {
      const transfer = new DataTransfer()
      transfer.items.add(file)
      input.files = transfer.files
      await fireEvent.change(input)
    }
    await select()
    if (subject === 'PictureFile' || state === 'Rejected') await expect(input.files!.length).toBe(0)
    if (state === 'Rejected') return void (await waitFor(() => expect(status).toHaveTextContent('Choose a JPEG')))
    if (state === 'Reselected') {
      if (subject === 'PhotoInput') input.value = ''
      await select()
    }
    await expect(status).toHaveTextContent(file.name)
    await expect(status).toHaveAttribute('data-count', state === 'Reselected' ? '2' : '1')
    return
  }
  const input = canvas.getByRole('textbox', { name: 'Name' })
  if (state === 'Disabled') return void (await expect(input).toBeDisabled())
  if (state === 'Invalid') await expect(input).toHaveAttribute('aria-invalid', 'true')
  await userEvent.click(subject === 'GlyphInput' ? input : canvas.getByText('Name'))
  await expect(input).toHaveFocus()
  await userEvent.keyboard('{End}Z')
  await expect(input).toHaveValue(((text ?? '') + 'Z').slice(0, 48))
  if ((text ?? '').length < 48) await userEvent.keyboard('{Backspace}')
  await expect(input).toHaveValue(text)
  if (state !== 'Focused') input.blur()
}
