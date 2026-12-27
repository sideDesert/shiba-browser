import { useState } from 'react'
import { expect, waitFor } from 'storybook/test'
import { renderToStaticMarkup } from 'react-dom/server'
import { QRCodeSVG } from 'qrcode.react'
import { InviteQR } from '../../src/components/ui/invite-qr'
import { InviteCodeField } from '../../src/components/ui/invite-code-field'
import { CopyCodeButton } from '../../src/components/ui/copy-code-button'
import { Key } from '../../src/components/ui/aqua-key'
import type { Check, Sample } from './scenario'

const destination = (code: string) => 'https://example.org/join/' + code

export function View({ subject, state, text = '' }: Sample) {
  const [code, setCode] = useState(text)
  if (subject === 'InviteCodeField') return <InviteCodeField code={code} />
  if (subject === 'CopyCodeButton') return <CopyCodeButton value={code} />
  return (
    <>
      <InviteQR
        url={destination(code)}
        title="Room invite"
        size={state === 'Thumbnail' ? 'thumbnail' : state === 'Preview' ? 'preview' : 'regular'}
      >
        {code}
      </InviteQR>
      <Key onClick={() => setCode(code === text ? 'AB12' : text)}>Change room</Key>
    </>
  )
}

export const check: Check = async ({ args: { subject, state, text = '' }, canvas, userEvent }) => {
  if (subject === 'InviteQR') {
    if (state === 'Changed') await userEvent.click(canvas.getByRole('button'))
    const markup = renderToStaticMarkup(
      <QRCodeSVG value={destination(state === 'Changed' ? 'AB12' : text)} marginSize={4} />
    )
    const svg = new DOMParser().parseFromString(markup, 'image/svg+xml')
    await expect(canvas.getByLabelText('Room invite').querySelector('path:last-child')!.getAttribute('d')).toBe(
      svg.querySelector('path:last-child')!.getAttribute('d')
    )
    return
  }
  if (subject === 'InviteCodeField') await expect(canvas.getByRole('textbox')).toHaveValue(text)
  if (state === 'Short' || state === 'Long') return
  const prior = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  const writes: string[] = []
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      async writeText(value: string) {
        writes.push(value)
        if (state === 'Failed') throw new Error('Denied')
      },
    },
  })
  try {
    await userEvent.click(canvas.getByRole('button'))
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent(state === 'Failed' ? 'Couldn’t copy' : 'Invite code copied')
    )
    await expect(writes).toEqual([text])
  } finally {
    if (prior) Object.defineProperty(navigator, 'clipboard', prior)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
}
