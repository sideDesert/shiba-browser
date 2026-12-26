import { fileURLToPath } from 'node:url'
import { code } from '../../test/browser/social-preview.mjs'

export async function explore({ page, step, fixture, touch, button }) {
  const press = locator => touch ? locator.tap() : locator.click()
  const text = name => page.getByRole('textbox', { name, exact: true })
  const message = text('Message')
  const dialog = page.getByRole('dialog')
  const inside = name => dialog.getByRole('button', { name, exact: true })
  const closed = () => dialog.waitFor({ state: 'hidden' })
  const bubble = content => page.locator('.aq-bubble').filter({ hasText: content })
  const value = (field, expected) => field.evaluate((el, expected) => {
    if (el.value !== expected) throw Error('Unexpected value in ' + el.getAttribute('aria-label'))
  }, expected)
  const sheet = (name, control, title = control, ready) => step('lounge-' + name, async () => {
    await press(typeof control === 'string' ? button(control) : control)
    await page.getByRole('dialog', { name: title, exact: true }).waitFor()
    if (ready) await ready.waitFor()
  })
  const dismiss = name => step('lounge-' + name, async () => {
    await press(inside('Done'))
    await closed()
  })

  await step('lounge-open', async () => {
    await press(button('Lounge'))
    await bubble(fixture.groupMessages[0].content).waitFor()
    await message.waitFor()
  })
  await step('lounge-type', async () => {
    await press(message)
    await message.pressSequentially('Film night on Friday?')
    await value(message, 'Film night on Friday?')
  })
  await step('lounge-send', async () => {
    await press(button('Send'))
    await bubble('Film night on Friday?').waitFor()
  })
  await step('lounge-message-options', async () => {
    await press(button('Message options').and(page.locator('.aq-line:has([data-own=true]) button')))
    await page.getByText('Read by 1', { exact: true }).waitFor()
  })
  await step('lounge-edit-message', async () => {
    await press(button('Edit message'))
    await text('Edit message').fill('Film night on Saturday?')
    await press(button('Save message'))
    await bubble('Film night on Saturday?').waitFor()
  })
  await step('lounge-reply', async () => {
    await press(button('Reply to Mika'))
    await button('Cancel reply').waitFor()
  })
  const mika = page.getByRole('option', { name: 'Mika', exact: true })
  await step('lounge-mention-suggestions', async () => {
    await message.pressSequentially('@Mi')
    await mika.waitFor()
  })
  await step('lounge-mention-select', async () => {
    await press(mika)
    await mika.waitFor({ state: 'hidden' })
    await value(message, '@Mika ')
  })
  await step('lounge-send-reply', async () => {
    await message.pressSequentially('See you there!')
    await press(button('Send'))
    const sent = bubble('See you there!')
    await sent.locator('blockquote').waitFor()
    await sent.locator('mark[data-member]').waitFor()
  })

  await sheet('new-chat', 'New Chat', 'New Chat', inside('Aya'))
  await step('lounge-message-search', async () => {
    await press(inside('Search this chat'))
    await text('Search this chat').fill('Saturday')
    await page.locator('.aq-compose').getByText('1/1', { exact: true }).waitFor()
  })
  await step('lounge-close-search', async () => {
    await press(page.locator('.aq-compose').getByRole('button', { name: 'Done', exact: true }))
    await text('Search this chat').waitFor({ state: 'hidden' })
  })
  await sheet('friends', 'Friends', 'Friends', inside('Aya'))
  await step('lounge-friend-search', async () => {
    await text('Find a friend').fill('Mika')
    await inside('Copy ID #100007').waitFor()
  })
  await step('lounge-friend-id-search', async () => {
    await text('Find a friend').fill('#100007')
    await inside('Add friend').waitFor()
  })
  await dismiss('close-friends')
  await sheet('invites', 'Invites', 'Invites', dialog.getByText('No pending invitations'))
  await dismiss('close-invites')

  await sheet('rooms', 'Rooms', 'Rooms', inside('Film club · Settings'))
  await sheet('create-dialog', 'Create room', 'Create room', text('Room name'))
  await step('lounge-create-draft', async () => {
    await text('Room name').fill('Cinema club')
    await inside('Create room').and(page.locator(':enabled')).waitFor()
  })
  await sheet('create-back', 'Back', 'Rooms')
  await sheet('join-dialog', 'Join room', 'Join room', text('Invite code or link'))
  await step('lounge-join-draft', async () => {
    await text('Invite code or link').fill(code)
    await inside('Join room').and(page.locator(':enabled')).waitFor()
  })
  await sheet('join-back', 'Back', 'Rooms')
  await sheet('room-settings', 'Film club · Settings', 'Room settings', text('Room name'))
  await sheet('members', 'View members', 'Members', inside('Mika'))
  await sheet('member-info', inside('Mika'), 'Member info')
  await sheet('member-back', 'Back', 'Members')
  await sheet('members-back', 'Back', 'Room settings')
  await sheet('invite-friends', 'Invite friends', 'Invite to Film club', inside('Replace invite link'))
  const aya = dialog.getByRole('checkbox', { name: 'Aya' })
  await sheet('add-friends', 'Add friends', 'Add friends', aya)
  await step('lounge-select-friend', async () => {
    await press(dialog.locator('label').filter({ hasText: 'Aya' }))
    await inside('Add selected').and(page.locator(':enabled')).waitFor()
  })
  await dismiss('close-room-settings')

  await step('lounge-preserve-draft', async () => {
    await message.fill('Group draft')
    await value(message, 'Group draft')
  })
  await sheet('conversation-picker', 'New Chat', 'New Chat', inside('Aya'))
  await step('lounge-filter-conversations', async () => {
    await text('Search friends and rooms').fill('Aya')
    await inside('Film club').waitFor({ state: 'hidden' })
    await inside('Aya').waitFor()
  })
  await step('lounge-direct', async () => {
    await press(inside('Aya'))
    await closed()
    await page.getByText('Start a conversation', { exact: true }).waitFor()
  })
  await step('lounge-direct-send', async () => {
    await message.fill('Free on Saturday?')
    await press(button('Send'))
    await bubble('Free on Saturday?').waitFor()
  })
  await sheet('direct-call-options', 'Call / Screen', 'Call or screen', inside('Call'))
  await dismiss('close-call-options')
  await step('lounge-return-to-room', async () => {
    await press(button('Rooms'))
    await press(inside('Film club'))
    await closed()
    await bubble('Film night on Saturday?').waitFor()
    await value(message, 'Group draft')
  })

  const photo = fileURLToPath(new URL('../../public/assets/wallpapers/harbor-light.webp', import.meta.url))
  await step('lounge-photo-preview', async () => {
    await page.locator('.aq-compose input[type=file]').setInputFiles(photo)
    await page.getByAltText('Photo preview').evaluate(image => image.decode())
  })
  await step('lounge-photo-send', async () => {
    await press(button('Send'))
    await page.getByAltText('Shared photo').evaluate(image => image.decode())
  })
  await step('lounge-photo-open', async () => {
    await press(page.getByRole('link', { name: 'Open photo' }))
    await page.getByAltText('Full size photo').evaluate(image => image.decode())
  })
  await step('lounge-photo-close', async () => {
    await press(button('Close photo'))
    await closed()
  })

  const tray = page.locator('.extended-glyph-screen').filter({ has: page.locator('.notification-drawer') })
  const settleTray = () => tray.evaluate(el => Promise.allSettled(el.getAnimations().filter(a => Number.isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished)))
  await step('lounge-notifications', async () => {
    await press(button('Notifications'))
    await tray.getByRole('status').filter({ hasText: 'ALL CLEAR' }).waitFor()
    await settleTray()
  })
  await step('lounge-close-notifications', async () => {
    await press(button('Notifications'))
    await tray.and(page.locator('[data-open=false]')).waitFor({ state: 'attached' })
    await settleTray()
  })
}
