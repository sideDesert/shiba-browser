import assert from 'node:assert/strict'
import { test } from 'node:test'
import { code, roomId, friend, requestId, host, handleRoomUpgrade } from './social-preview.mjs'

export function multiplayerTests(session) {
  for (const mobile of [false, true]) test('Friends keeps long names and IDs clear of Unfriend on ' + (mobile ? 'phone' : 'desktop'), async t => {
    const { page, open, button } = await session(t, mobile)
    const name = 'Alexandria Montgomery'
    const original = friend.display_name
    t.after(() => { friend.display_name = original })
    friend.display_name = name
    await open()
    await button('Friends').click()
    const label = page.getByRole('dialog').getByText(name, { exact: true })
    await label.waitFor()
    const [person, action] = await Promise.all([label.locator('xpath=ancestor::button').boundingBox(), button('Unfriend').boundingBox()])
    assert.ok(person.x + person.width <= action.x)
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.lastCopy = value } } }))
    for (const id of ['#100001', '#100006']) {
      const copy = button('Copy ID ' + id)
      const bounds = await copy.boundingBox()
      assert.ok(bounds.x + bounds.width <= action.x)
      await copy.click()
      await copy.and(page.locator('[data-copied]')).waitFor()
      assert.equal(await page.evaluate(() => window.lastCopy), id)
      assert.equal(await button('Unfriend').isVisible(), true)
    }
    await page.locator('[data-copied]').first().waitFor({ state: 'hidden' })
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('Denied') } })
    await button('Copy ID #100006').click()
    await page.getByText('Couldn’t copy. Select #100006 manually.').waitFor()
    assert.ok(await label.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))
  })

  test('Power menu cancels safely and logs out with a POST', async t => {
    const { page, button, origin } = await session(t, true)
    await page.goto(origin)
    await button('Power').tap()
    await button('Cancel').tap()
    await button('Lounge').waitFor()
    await button('Power').tap()
    await page.route('**/auth/logout', route => route.fulfill({ status: 204 }))
    const request = page.waitForRequest(origin + '/auth/logout', { timeout: 8000 })
    await button('Log out').tap()
    assert.equal((await request).method(), 'POST')
  })

  test('Lounge prepares an inert phone window without opening chat until tapped', async t => {
    const { page, button, input, origin } = await session(t, true)
    const requests = []
    page.on('request', request => {
      const url = new URL(request.url())
      const action = url.searchParams.get('action')
      if (url.pathname === '/api/lounge-icons') requests.push('icons')
      if (url.pathname === '/api/rooms' && ['history', 'events', 'members'].includes(action)) requests.push(action)
    })
    await page.goto(origin)
    const window = page.locator('.sv-workspace .aqua-window')
    await window.locator('.aq-compose').waitFor()
    assert.ok(await window.evaluate(node => node.inert && getComputedStyle(node).opacity === '0'))
    await button('Handbook').tap({ trial: true })
    assert.equal(await input.count(), 0)
    assert.equal(await button('Lounge').getAttribute('aria-pressed'), 'false')
    assert.deepEqual(requests, [])
    const readout = page.locator('.action-display [inert] .digital-status .glyph-marquee')
    const marquee = await readout.elementHandle()
    assert.equal(await button('2 members').count(), 0)
    assert.equal(await readout.locator('.screen-pass').first().evaluate(node => getComputedStyle(node).animationPlayState), 'paused')
    const prepared = await window.elementHandle()
    await button('Lounge').tap()
    await page.getByText('Start a conversation').waitFor()
    assert.ok(await prepared.evaluate(node => node.isConnected && !node.closest('[inert]') && getComputedStyle(node).opacity === '1'))
    assert.ok(await marquee.evaluate(node => node.isConnected && !node.closest('[inert]')))
    assert.ok(requests.includes('history'))
    assert.ok(!requests.includes('members'))
    assert.ok(!requests.includes('icons'))
    const icons = page.waitForRequest(request => request.url().includes('/api/lounge-icons?'))
    await button('2 members').tap()
    await icons
    await button('Mika').waitFor()
    assert.ok(requests.includes('members'))
    await button('Done').tap()
    await input.fill('Keep this draft')
    await button('Lounge').tap()
    await button('Lounge').tap()
    assert.equal(await input.inputValue(), 'Keep this draft')
  })

  test('a second room member sees the host and Join Screening over the live event stream', async t => {
    const { default: adapter } = await import('crossws/adapters/node')
    const { page, open, button, origin, fixture } = await session(t)
    const subscribed = Promise.withResolvers()
    const socket = adapter({ hooks: {
      message(peer, message) {
        const event = message.json()
        if (event.type !== 'subscribe' || event.chatroom_id !== roomId) return
        peer.send(JSON.stringify({ type: 'subscribed', data: { chatroom_id: roomId } }))
        if (peer.request.headers.get('authorization') === 'Bearer guest-session') subscribed.resolve(peer)
      },
    } })
    t.after(handleRoomUpgrade(socket.handleUpgrade))
    const guest = await page.context().browser().newPage({ viewport: { width: 390, height: 844 } })
    guest.setDefaultTimeout(4000)
    await guest.context().addCookies([{ name: 'shiba_access', value: 'guest-session', url: origin, httpOnly: true }])
    await open()
    await guest.goto(origin + '/rooms/' + roomId)
    const action = name => guest.getByRole('button', { name, exact: true })
    await action('Start Screening').waitFor()
    const peer = await Promise.race([subscribed.promise, guest.waitForTimeout(3000)])
    assert.ok(peer, 'guest subscribed to room')
    const notify = type => peer.send(JSON.stringify({ type, data: { chatroom_id: roomId } }))
    const admission = Promise.withResolvers()
    await page.route('**/api/rooms?action=start-call&*', async route => {
      notify('browser_started')
      await admission.promise
      await route.abort()
    })
    try {
      const read = guest.waitForResponse(r => r.url().includes('/api/rooms?action=rooms'))
      await button('Start Screening').click()
      await read
      Object.assign(fixture.room, { screening_state: 'screening', screening_viewers: 1, screening_host_id: host.id })
      await action('Join Screening').waitFor({ timeout: 3000 })
      const display = guest.locator('.aq-display')
      await display.getByText('Rowan is screening').waitFor({ state: 'attached' })
      assert.equal(await display.getByText('ROWAN', { exact: true }).count(), 1)
      fixture.room.screening_state = 'idle'
      delete fixture.room.screening_viewers
      delete fixture.room.screening_host_id
      notify('screening_changed')
      await action('Start Screening').waitFor({ timeout: 2000 })
      assert.equal(await display.getByText('TOMOSHIBI').count(), 1)
      Object.assign(fixture.room, { screening_state: 'screening', screening_viewers: 1, screening_host_id: host.id })
      notify('screening_changed')
      await action('Join Screening').waitFor({ timeout: 1000 })
    } finally {
      admission.resolve()
      await guest.close()
    }
  })

  test('first screening keeps its pending admission during slow room navigation', async t => {
    const { page, open, button, fixture } = await session(t)
    const access = Promise.withResolvers()
    const admission = Promise.withResolvers()
    fixture.pendingRoom = access.promise
    await page.route('**/api/rooms?action=start-call&*', async route => {
      await admission.promise
      await route.fulfill({ status: 503, json: {} })
    })
    await open()
    try {
      await button('Start Screening').click()
      await page.getByText('Connecting…', { exact: true }).first().waitFor()
      await page.getByText('Opening Lounge…').first().waitFor()
      access.resolve()
      await page.waitForURL('**/rooms/' + roomId)
      await page.getByText('Opening Lounge…').first().waitFor({ state: 'hidden' })
      assert.ok(await button('Leave call').isVisible())
    } finally {
      access.resolve()
      admission.resolve()
    }
  })

  test('a member can start an idle screening without promotion', async t => {
    const { page, open, button, fixture } = await session(t, false, '/rooms/' + roomId)
    fixture.room.my_role = 'member'
    const start = '**/api/rooms?action=start-call&*'
    await page.route(start, route => route.fulfill({ status: 503, json: {} }))
    await open()
    const request = page.waitForRequest(start)
    await button('Start Screening').click()
    assert.equal((await request).method(), 'POST')
  })

  test('a stale room list cannot advertise an ended call or screening', async t => {
    const { page, open, button, fixture } = await session(t, false, '/rooms/' + roomId)
    fixture.room.my_role = 'member'
    fixture.room.screening_state = 'call'
    fixture.room.screening_viewers = 1
    const check = Promise.withResolvers()
    const requested = Promise.withResolvers()
    await page.route('**/api/rooms?action=call&*', async route => {
      requested.resolve()
      await check.promise
      await route.fulfill({ json: null })
    })
    await open()
    await requested.promise
    assert.equal(await button('Join Call').count(), 0)
    check.resolve()
    await button('Start Screening').waitFor()
    await page.getByText('No screening active', { exact: true }).waitFor()
    assert.equal(await page.locator('.aq-nav [data-state="call"]').count(), 0)
    fixture.room.screening_state = 'screening'
    await page.reload()
    await button('Start Screening').waitFor()
    assert.equal(await button('Join Screening').count(), 0)
    assert.equal(fixture.joinAttempts ?? 0, 0)
  })

  test('a still-live watch invite requests admission and handles a last-moment departure', async t => {
    const { page, button, fixture, origin } = await session(t)
    Object.assign(fixture.room, { my_role: 'member', screening_state: 'screening', screening_viewers: 1 })
    fixture.invitations = [{ id: roomId, name: 'Film club', from: 'Aya', code, streaming: true }]
    await page.goto(origin)
    await button('Lounge').click()
    await button('Invites (1)').click()
    await button('Join & Watch').click()
    await page.getByText('This screening has ended.', { exact: true }).first().waitFor()
    assert.equal(fixture.joinAttempts, 1)
  })

  test('a member can start across role changes and exits a revoked deep link', async t => {
    const { page, open, button, origin } = await session(t)
    const guest = await page.context().browser().newPage()
    guest.setDefaultTimeout(5000)
    await guest.context().addCookies([{ name: 'shiba_access', value: 'guest-session', url: origin, httpOnly: true }])
    await guest.addInitScript(() => {
      window.EventSource = class {
        constructor(url) {
          if (url.includes('action=events')) window.roomEvents = this
        }
        close() {}
      }
    })
    const action = name => guest.getByRole('button', { name, exact: true })
    const notify = data => guest.evaluate(data => window.roomEvents.onmessage({ data }), data)
    await open()
    await guest.goto(origin + '/rooms/' + roomId)
    await action('Start Screening').waitFor()
    assert.equal(await action('Start Screening').isEnabled(), true)
    await button('Mika').click()
    await button('Info…').click()
    await button('Make admin').click()
    await button('Dismiss as admin').waitFor()
    await notify('membership')
    await action('Start Screening').waitFor()
    await button('Dismiss as admin').click()
    await button('Make admin').waitFor()
    await notify('membership')
    await action('Start Screening').waitFor()
    await button('Remove member').click()
    await button('Remove member').click()
    await page.getByText('This member is no longer available.').waitFor()
    await notify('room-deleted')
    await guest.waitForURL(origin + '/')
    assert.equal(await guest.getByText('Film club', { exact: true }).count(), 0)
  })

  for (const mode of ['call', 'screening']) test('direct ' + mode + ' starts before acceptance and keeps the DM selected', async t => {
    const { page, open, button, fixture, origin } = await session(t)
    let invitation = null
    const actions = []
    fixture.onDirect = (method, body, json) => {
      if (method === 'POST') {
        actions.push(body)
        invitation = body.action === 'end' ? null :
          { id: requestId, name: 'Aya', peer: friend.id, mode, outgoing: true, roomReady: true, accepted: false }
      }
      return json(invitation)
    }
    const start = '**/api/rooms?action=start-call&room=' + requestId
    let starts = 0
    const release = Promise.withResolvers()
    await page.route(start, async route => {
      starts++
      await release.promise
      await route.fulfill({ status: 503, json: {} })
    })
    await page.route('**/api/rooms?action=call&room=' + requestId, route => route.fulfill({ json: null }))
    await open()
    await button('Aya').click()
    await button('Call / Screen').click()
    const admission = page.waitForRequest(start)
    await button(mode === 'call' ? 'Call' : 'Start Screening').click()
    await admission
    await button('Leave call').waitFor()
    assert.equal(invitation.accepted, false)
    await button('Film club').first().click()
    await button('Return to Call').click()
    await button('Leave call').waitFor()
    assert.equal(await button('Invite to call').count(), 0)
    if (mode === 'screening') {
      await button('Invites (1)').waitFor()
      invitation.solo = true
      await button('Invites').waitFor()
      await button('Leave call').waitFor()
    }
    assert.deepEqual(actions, [{ action: mode, id: friend.id }])
    release.resolve()
    await button('Call / Screen').waitFor()
    assert.deepEqual(actions[1], { action: 'end', id: requestId })
    assert.equal(page.url(), origin + '/')
    assert.equal(starts, 1)
  })

  test('direct call names the friend who declined', async t => {
    const { page, open, button, fixture } = await session(t)
    const release = Promise.withResolvers()
    await page.route('**/api/rooms?action=call&room=' + requestId, route => route.fulfill({ json: null }))
    await page.route('**/api/rooms?action=start-call&room=' + requestId, async route => {
      await release.promise
      await route.fulfill({ status: 503, json: {} })
    })
    const call = { id: requestId, name: 'Aya', peer: friend.id, mode: 'call', outgoing: true, roomReady: true, accepted: false }
    fixture.onDirect = (method, body, json, url) => {
      if (method === 'POST') return json(call)
      return json(url.searchParams.get('watching') === requestId ? { ...call, declined: true } : null)
    }
    await open()
    await button('Aya').click()
    await button('Call / Screen').click()
    await button('Call').click()
    await button('Leave call').waitFor()
    await page.getByText('Aya declined the call').first().waitFor()
    release.resolve()
    await button('Leave call').waitFor({ state: 'hidden' })
    await button('Call / Screen').waitFor()
  })

  for (const [accept, guest] of [[true, false], [false, false], [true, true]]) test('incoming direct call ' + (guest ? 'joins as a guest' : accept ? 'accepts and joins' : 'declines'), async t => {
    const { page, open, button, fixture } = await session(t, !accept)
    let invitation = { id: requestId, name: 'Aya', peer: friend.id, mode: 'call', outgoing: false, accepted: false, guest }
    const actions = []
    fixture.onDirect = (method, body, json) => {
      if (method === 'POST') {
        actions.push(body)
        invitation = body.action === 'end' ? null : { ...invitation, accepted: true }
      }
      return json(invitation)
    }
    let live = false
    const join = '**/api/rooms?action=join-call&room=' + requestId
    await page.route('**/api/rooms?action=call&room=' + requestId, route => route.fulfill({ json: live ? roomId : null }))
    await page.route(join, route => route.fulfill({ status: 503, json: {} }))
    await open()
    await button('View').click()
    if (guest) await page.getByText('Join an ongoing call').waitFor()
    await button(accept ? 'Accept' : 'Decline').click()
    if (accept) {
      await button('Connecting…').waitFor()
      const admission = page.waitForRequest(join)
      live = true
      await admission
    } else await button('Invites').waitFor()
    assert.deepEqual(actions[0], { action: accept ? 'accept' : 'end', id: requestId })
  })
}
