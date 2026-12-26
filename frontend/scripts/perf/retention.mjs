import assert from 'node:assert/strict'
import { prepare as calls } from './calls.mjs'
import { prepare as history } from './history.mjs'

export function prepare(fixture) {
  history(fixture)
  calls(fixture)
  delete fixture.room.screening_state
  delete fixture.room.screening_viewers
  fixture.guest = { ...fixture.direct, guest: true, id: fixture.room.id }
  fixture.direct = null
}

export async function explore({ page, step, button, touch, fixture, cycles }) {
  const press = locator => touch ? locator.tap() : locator.click()
  const dialog = page.getByRole('dialog')
  const inside = name => dialog.getByRole('button', { name, exact: true })
  const lounge = page.locator('.desk-window[data-app="Lounge"]')
  const terminal = page.locator('.desk-window[data-app="Sidedesert"]')
  const desktop = page.locator('.hibari-console[data-open=false]:not([data-moving]) .sv-shutter:not([inert])')
  const log = page.getByRole('log', { name: 'Messages', exact: true })
  const thread = async (latest, count) => {
    await log.locator('[data-message-id="' + latest.id + '"]').waitFor()
    assert.equal(await log.locator('[data-message-id]').count(), count)
  }
  const group = () => thread(fixture.groupMessages[0], 100)

  for (let n = 0; n <= cycles; n++) {
    const checkpoint = (name, action, settle) => step('retention-' + name + '-' + n, action, settle)
    await checkpoint('history', async () => {
      await press(button('Lounge'))
      await group()
    })
    await checkpoint('settings', async () => {
      await press(button('Settings'))
      await page.locator('.sv-back[aria-hidden=false] .rig-wheel:not([inert])').waitFor()
    })
    await checkpoint('call', async () => {
      await press(button('Return to desktop'))
      await desktop.waitFor()
      fixture.direct = { ...fixture.guest }
      await press(button('View'))
      await dialog.getByText('Join an ongoing call', { exact: true }).waitFor()
      await press(inside('Accept'))
      await dialog.waitFor({ state: 'hidden' })
      await button('Connecting…').waitFor()
      await thread(fixture.messages.at(-1), fixture.messages.length)
      assert.equal(fixture.direct.accepted, true)
    })
    await checkpoint('terminal', async () => {
      await press(button('Sidedesert'))
      const input = terminal.getByLabel('Terminal command', { exact: true })
      await input.fill('weather')
      await input.press('Enter')
      await terminal.getByRole('log').locator(':scope > div:last-child').filter({ hasText: 'second sunset' }).waitFor()
    })
    await checkpoint('closed', async () => {
      await press(button('Close Sidedesert'))
      await terminal.waitFor({ state: 'detached' })
      await press(button('Connecting…'))
      await press(inside('Leave call'))
      await dialog.waitFor({ state: 'hidden' })
      await button('Call / Screen').waitFor()
      assert.equal(fixture.direct, null)
      assert.deepEqual(fixture.callActions.slice(n * 2), [
        { action: 'accept', id: fixture.guest.id },
        { action: 'end', id: fixture.guest.id },
      ])
      assert.ok(!fixture.joinAttempts)
      await press(button('Rooms'))
      await press(inside('Film club'))
      await dialog.waitFor({ state: 'hidden' })
      await group()
      await press(button('Lounge'))
      await lounge.waitFor({ state: 'hidden' })
      await desktop.waitFor()
    })
    await checkpoint('idle', async () => {}, 5500)
  }
}
