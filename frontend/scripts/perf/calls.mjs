import assert from 'node:assert/strict'
import { friend, requestId } from '../../test/browser/social-preview.mjs'

const guestId = 'd3c91984-67e4-4b7c-b59c-1a0a33bb6840'
const outgoingId = 'edcd098a-f4b3-4119-9e0c-d96a67534817'
const incoming = { id: requestId, peer: friend.id, name: friend.display_name, mode: 'call', outgoing: false, accepted: false }
const busy = 'One of you is already in a direct call.'

export function prepare(fixture) {
  fixture.accepted = true
  fixture.notifications = []
  Object.assign(fixture.room, { my_role: 'admin', screening_state: 'call', screening_viewers: 2 })
  fixture.direct = { ...incoming }
  fixture.callActions = []
  fixture.onDirect = (method, body, json) => {
    if (method === 'GET') return json(fixture.direct)
    fixture.callActions.push(body)
    if (body.action === 'end' && fixture.direct && fixture.direct.id === body.id) {
      fixture.direct = null
    } else if (body.action === 'accept' && fixture.direct && fixture.direct.id === body.id) {
      fixture.direct = { ...fixture.direct, accepted: true }
    } else if (body.action === 'call' && body.id === friend.id && !fixture.direct) {
      fixture.direct = { ...incoming, id: outgoingId, outgoing: true, roomReady: false }
    } else if (body.action === 'screening' && body.id === friend.id) {
      return json({ error: 'busy', message: busy }, 409)
    } else {
      return json({ error: 'unavailable', message: 'This invitation is no longer available.' }, 409)
    }
    return json(fixture.direct)
  }
}

export async function explore({ page, step, fixture, touch, button }) {
  const press = control => touch ? control.tap() : control.click()
  const dialog = page.getByRole('dialog')
  const inside = name => dialog.getByRole('button', { name, exact: true })
  const hint = name => dialog.getByText(name, { exact: true })
  const visit = (name, control, result) => step('calls-' + name, async () => {
    await press(control)
    await result.waitFor()
  })
  const close = (name, control, result) => step('calls-' + name, async () => {
    await press(inside(control))
    await dialog.waitFor({ state: 'hidden' })
    await result.waitFor()
  })
  const options = button('Call / Screen')
  const view = button('View')
  const alert = page.locator('.action-toast [role=alert]')

  await visit('open-lounge', button('Lounge'), button('Join Call'))
  await view.waitFor()
  await visit('review-notification', view, hint('Incoming call'))
  await close('decline', 'Decline', button('Invites'))
  assert.deepEqual(fixture.callActions, [{ action: 'end', id: requestId }])

  await visit('rooms', button('Rooms'), inside('Film club · Settings'))
  await visit('room-panel', inside('Film club · Settings'), inside('End call for everyone'))
  await visit('review-end', inside('End call for everyone'), inside('Confirm: End call for everyone'))
  await visit('cancel-end', inside('Cancel'), inside('End call for everyone'))
  await visit('members', inside('View members'), inside('Mika'))
  await visit('participant', inside('Mika'), inside('Mute in call'))
  await visit('mute', inside('Mute in call'), inside('Unmute in call'))
  assert.equal(fixture.muted, true)
  await visit('unmute', inside('Unmute in call'), inside('Mute in call'))
  assert.equal(fixture.muted, false)
  await visit('review-remove', inside('Remove from call'), inside('Confirm: Remove from call'))
  await visit('cancel-remove', inside('Cancel'), inside('Remove from call'))
  assert.ok(!fixture.kicked)
  await close('close-panel', 'Done', button('Join Call'))

  await visit('new-chat', button('New Chat'), inside('Aya'))
  await close('select-friend', 'Aya', options)
  await visit('direct-options', options, inside('Call'))
  await close('outgoing-waiting', 'Call', button('Calling…'))
  await visit('open-outgoing', button('Calling…'), hint('Waiting for an answer…'))
  await close('cancel-outgoing', 'Cancel', options)
  assert.deepEqual(fixture.callActions.slice(1), [
    { action: 'call', id: friend.id },
    { action: 'end', id: outgoingId },
  ])

  fixture.direct = { ...incoming, guest: true, id: guestId }
  await view.waitFor({ timeout: 15000 })
  await visit('review-guest', view, hint('Join an ongoing call'))
  await close('accept-guest', 'Accept', button('Connecting…'))
  await visit('pending-guest', button('Connecting…'), inside('Leave call'))
  await close('leave-pending', 'Leave call', options)
  assert.deepEqual(fixture.callActions.slice(3), [
    { action: 'accept', id: guestId },
    { action: 'end', id: guestId },
  ])

  await visit('screening-options', options, inside('Start Screening'))
  await visit('screening-busy', inside('Start Screening'), alert.filter({ hasText: busy }))
  assert.deepEqual(fixture.callActions.slice(5), [{ action: 'screening', id: friend.id }])
  await close('dismiss-options', 'Done', options)
  assert.equal(fixture.direct, null)
  assert.ok(!fixture.joinAttempts)
}
