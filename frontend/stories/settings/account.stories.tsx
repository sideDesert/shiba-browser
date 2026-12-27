import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Action, type AccountSource } from '../../src/application/service/account-preview'
import type { Draft } from '../../src/application/service/account-state'
import { controls, resetSettings, screen, Tube, upload } from './fixture'
import { HardwareVolume } from '../../src/shared/audio/use-sound'

export default { title: 'SHIBA II/Settings/Account', beforeEach: resetSettings } satisfies Meta
const deleted = fn(async (_target: 'account' | 'browser') => {})
const logout = fn()
const action = fn()
type Scenario = 'ready' | 'loading' | 'failed' | 'saving' | 'rejected' | 'checking' | 'inactive' | 'offline'
function Connected({ mode }: { mode: Scenario }) {
  const [name, setName] = useState('Alex')
  const [portrait, setPortrait] = useState('')
  const [failed, setFailed] = useState(mode === 'failed')
  const [offline, setOffline] = useState(mode === 'offline')
  const [out, setOut] = useState(false)
  const source: AccountSource = {
    profile:
      mode === 'loading'
        ? { phase: 'loading' }
        : failed
          ? { phase: 'failed', retry: () => setFailed(false) }
          : { phase: 'ready', displayName: name, avatarUrl: portrait, email: 'alex@example.org' },
    canUpload: true,
    setActive: () => {},
    save: async (draft: Draft) => {
      if (mode === 'saving') return new Promise<void>(() => {})
      if (mode === 'rejected') throw new Error('Save rejected')
      const picture = draft.portrait
      if (picture instanceof File) {
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = reject
          reader.readAsDataURL(picture)
        })
        setPortrait(data)
      } else setPortrait(picture ?? '')
      setName(draft.name)
    },
    browserStatus: async () => {
      if (mode === 'checking') return new Promise(() => {})
      if (offline) {
        setOffline(false)
        throw new Error('Offline')
      }
      return { is_active: mode !== 'inactive' }
    },
    deleteData: deleted,
  }
  return (
    <HardwareVolume.Provider value={0}>
      {out ? (
        <Tube>Signed out</Tube>
      ) : (
        <Tube
          source={source}
          onLogout={() => {
            logout()
            setOut(true)
          }}
          tab={1}
        />
      )}
    </HardwareVolume.Provider>
  )
}
function connected(mode: Scenario, play: NonNullable<StoryObj['play']>): StoryObj {
  return { render: () => <Connected mode={mode} />, play }
}
const local = { tab: 1 }
async function edit(root: HTMLElement, value = 'Taylor') {
  const input = controls(root).getByRole('textbox')
  await userEvent.clear(input)
  if (value) await userEvent.type(input, value, { skipClick: true, delay: null })
  await expect(input).toHaveValue(value)
  return input
}
export const AccountPreview = screen(local, async ({ canvasElement }) => {
  await edit(canvasElement)
  await expect(canvasElement.querySelector('.account-card')).toHaveTextContent('TAYLOR')
})
export const AccountControls = screen(local, async ({ canvasElement }) => {
  const { click, getByRole, findByRole } = controls(canvasElement)
  const input = await edit(canvasElement, 'x'.repeat(24))
  await userEvent.type(input, 'y')
  await expect(input).toHaveValue('x'.repeat(24))
  await click('Save changes')
  await expect(await findByRole('status')).toHaveAccessibleName('Saved')
  await expect(getByRole('textbox')).toHaveValue('x'.repeat(24))
})
export const EmptyName = screen(local, async ({ canvasElement }) => {
  await edit(canvasElement, '')
  await expect(controls(canvasElement).button('Save changes')).toBeDisabled()
})
export const PortraitUpload = screen(local, async ({ canvasElement }) => {
  await upload(canvasElement, 'Avatar file')
  await expect(await controls(canvasElement).findByRole('button', { name: 'Remove' })).toBeVisible()
})
export const PortraitRemoval = screen(local, async ({ canvasElement }) => {
  const { findByRole, queryByRole } = controls(canvasElement)
  await upload(canvasElement, 'Avatar file')
  await userEvent.click(await findByRole('button', { name: 'Remove' }))
  await expect(queryByRole('button', { name: 'Save changes' })).toBeNull()
})
export const SignedOut = screen(local, async ({ canvasElement }) => {
  const { click, button } = controls(canvasElement)
  await click('Log out')
  await expect(button('Sign in with Google')).toBeEnabled()
})
export const SignIn = screen(local, async ({ canvasElement }) => {
  const { click, button } = controls(canvasElement)
  await click('Log out')
  await click('Sign in with Google')
  await expect(button('Log out')).toBeEnabled()
})
export const ConnectedAccount = connected('ready', async ({ canvasElement }) => {
  const input = await edit(canvasElement, 'L'.repeat(100))
  await userEvent.type(input, 'X')
  await expect(input).toHaveValue('L'.repeat(100))
  await controls(canvasElement).click('Save changes')
  await expect(input).toHaveValue('L'.repeat(100))
})
export const Loading = connected('loading', async ({ canvasElement }) => {
  const { button, getByText } = controls(canvasElement)
  await expect(getByText('LOADING PROFILE')).toBeInTheDocument()
  await expect(button('Manage data')).toBeEnabled()
})
export const Failed = connected('failed', async ({ canvasElement }) => {
  await expect(controls(canvasElement).button('Retry profile')).toBeEnabled()
})
export const Retry = connected('failed', async ({ canvasElement }) => {
  await controls(canvasElement).click('Retry profile')
  await expect(controls(canvasElement).getByRole('textbox')).toHaveValue('Alex')
})
export const LogOut = connected('ready', async ({ canvasElement }) => {
  await controls(canvasElement).click('Log out')
  await expect(logout).toHaveBeenCalledOnce()
})
export const Saving = connected('saving', async ({ canvasElement }) => {
  const input = await edit(canvasElement)
  await controls(canvasElement).click('Save changes')
  await expect(input).toBeDisabled()
  await expect(controls(canvasElement).button('Log out')).toBeDisabled()
})
export const Dirty = connected('ready', async ({ canvasElement }) => {
  await edit(canvasElement)
  await expect(controls(canvasElement).button('Manage data')).toBeDisabled()
})
function prompt(choice?: string, mode: Scenario = 'ready') {
  return connected(mode, async ({ canvasElement }) => {
    const { click, tab, button, getByRole, findByRole } = controls(canvasElement)
    await edit(canvasElement)
    await userEvent.click(tab('System'))
    await expect(button('Stay')).toBeVisible()
    if (!choice) return
    await click(choice)
    if (mode === 'rejected') await expect(await findByRole('status')).toHaveAccessibleName('Save rejected')
    if (choice !== 'Stay' && mode !== 'rejected') {
      await expect(tab('System')).toHaveAttribute('aria-selected', 'true')
      await userEvent.click(tab('Account'))
    }
    await expect(getByRole('textbox')).toHaveValue(choice === 'Discard' ? 'Alex' : 'Taylor')
  })
}
export const UnsavedChangesPrompt = prompt()
export const Stay = prompt('Stay')
export const Discard = prompt('Discard')
export const Save = prompt('Save')
export const Rejected = prompt('Save', 'rejected')

function data(mode: Scenario, target?: 'account' | 'browser', cancel = false) {
  return connected(mode, async ({ canvasElement }) => {
    const { click, findByText, findByRole, getByRole } = controls(canvasElement)
    await click('Manage data')
    if (mode === 'offline') await userEvent.click(await findByRole('button', { name: 'Retry browser status' }))
    await expect(
      await findByText(
        mode === 'checking' ? 'CHECKING BROWSER' : mode === 'inactive' ? 'BROWSER INACTIVE' : 'BROWSER ACTIVE'
      )
    ).toBeInTheDocument()
    if (!target) return
    await click(target === 'browser' ? 'Reset browser' : 'Delete account')
    if (cancel) {
      await click('Cancel')
      await expect(deleted).not.toHaveBeenCalled()
      await click('Back to account')
      await expect(getByRole('textbox')).toHaveValue('Alex')
    } else {
      await click(target === 'browser' ? 'Confirm browser reset' : 'Confirm account deletion')
      await waitFor(() => expect(deleted.mock.calls[0][0]).toBe(target))
    }
  })
}
export const AccountData = data('ready')
export const Checking = data('checking')
export const Inactive = data('inactive')
export const RetryBrowserStatus = data('offline')
export const CancelBrowserReset = data('ready', 'browser', true)
export const CancelDeletion = data('ready', 'account', true)
export const ConfirmBrowserReset = data('ready', 'browser')
export const ConfirmAccountDeletion = data('ready', 'account')
export const AccountAction: StoryObj = {
  render: () => (
    <Tube>
      <Action run={action}>Save</Action>
      <Action run={action} disabled>
        Discard
      </Action>
    </Tube>
  ),
  play: async ({ canvasElement }) => {
    const { click, button } = controls(canvasElement)
    await expect(button('Discard')).toBeDisabled()
    await click('Save')
    await expect(action).toHaveBeenCalledOnce()
  },
}
export const BrowserStatusFailed = connected('offline', async ({ canvasElement }) => {
  const { click, findByRole } = controls(canvasElement)
  await click('Manage data')
  await expect(await findByRole('button', { name: 'Retry browser status' })).toBeEnabled()
})
function confirmation(target: 'browser' | 'account') {
  return connected('ready', async ({ canvasElement }) => {
    const { click, button } = controls(canvasElement)
    await click('Manage data')
    await click(target === 'browser' ? 'Reset browser' : 'Delete account')
    await expect(button(target === 'browser' ? 'Confirm browser reset' : 'Confirm account deletion')).toBeEnabled()
    await expect(deleted).not.toHaveBeenCalled()
  })
}
export const ResetPrompt = confirmation('browser')
export const DeletePrompt = confirmation('account')
