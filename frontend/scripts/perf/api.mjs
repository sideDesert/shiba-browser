import assert from 'node:assert/strict'
import { match, requestId } from '../../test/browser/social-preview.mjs'
import { prepare as history } from './history.mjs'

export function prepare(fixture) {
  history(fixture)
  fixture.groupMessages.length = 50
  fixture.messageTime = '2026-01-07T12:00:00Z'
}

export async function explore({ page, step, fixture, touch, button }) {
  const press = target => target[touch ? 'tap' : 'click']()
  const command = page.getByLabel('Terminal command', { exact: true })
  const field = page.getByRole('textbox', { name: 'Message', exact: true })
  const log = page.getByRole('log', { name: 'Messages', exact: true })
  const message = id => log.locator('[data-message-id="' + id + '"]')
  const dial = page.getByLabel('Settings dial', { exact: true })
  const change = async (menu, name, id) => {
    await press(button(menu))
    await press(page.getByRole('dialog').getByRole('button', { name, exact: true }))
    await message(id).waitFor()
    await field.waitFor()
  }
  const observe = async () => {}
  await step('idle-desktop', observe, 12500)
  await step('terminal-open', async () => {
    await press(button('Sidedesert'))
    await command.waitFor()
  })
  await step('terminal-command', async () => {
    await command.fill('weather')
    await command.press('Enter')
    await page.getByText('second sunset', { exact: false }).first().waitFor()
  })
  await step('terminal-close', async () => {
    await press(button('Close Sidedesert'))
    await command.waitFor({ state: 'hidden' })
  })
  await step('settings-open', async () => {
    await press(button('Settings'))
    await page.locator('.sv-back[aria-hidden=false] .rig-wheel:not([inert])').waitFor()
  })
  await step('account-open', async () => {
    await dial.press('ArrowRight')
    await page.getByRole('textbox', { name: 'Display name' }).waitFor()
  })
  await step('settings-close', async () => {
    await press(button('Return to desktop'))
    await page.locator('.hibari-console[data-open=false]:not([data-moving]) .sv-shutter:not([inert])').waitFor()
  })
  await step('lounge-open', async () => {
    await press(button('Lounge'))
    await message(fixture.groupMessages[0].id).waitFor()
    assert.equal(await log.locator('[data-message-id]').count(), 50)
    await field.waitFor()
  })
  await step('idle-group', observe, 12500)
  await step('poll-new-message', async () => {
    fixture.groupMessages.unshift({ id: requestId, user_id: match.id, user: match, content: 'Seats reserved.',
      created_at: '2026-01-07T12:01:00Z' })
    fixture.groupMessages.pop()
    await message(requestId).waitFor()
  })
  await step('direct-open', () => change('New Chat', 'Aya', fixture.messages.at(-1).id))
  await step('idle-direct', observe, 11000)
  await step('direct-type', async () => {
    await field.pressSequentially('Save me a seat')
    assert.equal(await field.inputValue(), 'Save me a seat')
  })
  await step('group-return', () => change('Rooms', 'Film club', requestId))
  await step('direct-return', async () => {
    await change('New Chat', 'Aya', fixture.messages.at(-1).id)
    assert.equal(await field.inputValue(), 'Save me a seat')
  })
  await step('lounge-minimize', async () => {
    await press(button('Lounge'))
    await field.waitFor({ state: 'hidden' })
  })
  await step('idle-minimized', observe, 12500)
  await step('lounge-restore', async () => {
    await press(button('Lounge'))
    await field.waitFor()
    assert.equal(await field.inputValue(), 'Save me a seat')
  })
}
