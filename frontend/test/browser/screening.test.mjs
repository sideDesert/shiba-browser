import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer as createBackend } from 'node:http'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

async function setup(t, viewport) {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
  t.after(() => server.close())
  await server.listen()
  const devOrigin = 'http://127.0.0.1:' + server.httpServer.address().port
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport })
  t.after(() => page.close())
  return { page, devOrigin }
}

test('screening controls preserve roster resizing, participant focus and field note navigation', async t => {
  const { page, devOrigin } = await setup(t, { width: 1280, height: 800 })
  await page.goto(devOrigin + '/playground?component=room-layouts')
  const roster = page.getByRole('complementary', { name: 'Participants' })
  const divider = page.getByRole('separator', { name: 'Resize participant videos' })
  await page.waitForLoadState('networkidle')
  const width = (await roster.boundingBox()).width
  await divider.press('ArrowLeft')
  await page.waitForFunction(initial => document.querySelector('.room-concept-roster').getBoundingClientRect().width !== initial, width, { timeout: 3000 })
  const you = roster.getByRole('article', { name: 'You', exact: true })
  await you.getByRole('button', { name: 'Minimize You video' }).press('Enter')
  const restore = you.getByRole('button', { name: 'Restore You video' })
  assert.ok(await restore.evaluate(el => el === document.activeElement))
  await restore.press('Enter')
  await you.getByRole('button', { name: 'Turn camera off' }).press('Enter')
  await you.getByRole('button', { name: 'Turn camera on' }).waitFor({ state: 'attached' })
  await page.getByRole('button', { name: 'Minimize all videos' }).click()
  await roster.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'Restore all videos' }).click()
  await roster.waitFor()
  await page.getByRole('button', { name: 'Leave call' }).click()
  await page.getByRole('button', { name: 'Rejoin call' }).click()
  await roster.waitFor()

  await page.goto(devOrigin + '/playground?component=browser-room')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Next field note' }).click()
  await page.getByRole('heading', { name: 'The garden after rain' }).waitFor()
  await page.getByRole('button', { name: 'Previous field note' }).click()
  await page.getByRole('heading', { name: 'Beyond the harbor' }).waitFor()
  assert.ok(await page.getByRole('button', { name: 'Previous field note' }).isDisabled())
})

test('narrow cinema cards use the available width and expose their people by keyboard', async t => {
  const { page, devOrigin } = await setup(t, { width: 390, height: 840 })
  await page.goto(devOrigin + '/playground?component=cinema&data=worst')
  await page.waitForLoadState('networkidle')
  const card = page.locator('.cinema-highlight-card').first()
  const title = card.getByRole('heading').first()
  assert.ok(await title.evaluate(el => el.clientWidth >= el.parentElement.clientWidth - 1 && getComputedStyle(el).borderTopWidth === '0px'))
  const trigger = card.getByRole('button', { name: 'People in ' + await title.textContent(), exact: true })
  await trigger.press('Enter')
  const people = page.getByRole('dialog', { name: await title.textContent(), exact: true })
  await people.getByRole('heading', { name: 'In screening', exact: false }).waitFor()
  await page.keyboard.press('Escape')
  await people.waitFor({ state: 'hidden' })
  assert.ok(await trigger.evaluate(el => el === document.activeElement))
})

test('Cinema room cards handle host and guest entry independently of People', async t => {
  const roomId = 'fb909601-c133-4149-9afb-9b41ac491a34'
  const host = { id: '58c2e3f9-501f-4f92-aaf0-5f4a26901fb4', display_name: 'Room host' }
  const admin = { id: '571fc5b6-9330-48ab-bfad-c2bd07be7b9b', display_name: 'Room admin' }
  const guest = { id: '28bd9033-f318-4cca-af48-aba4178d07b9', display_name: 'Room guest' }
  const roomPath = '/api/chatrooms/' + roomId
  const attempts = []
  let live = false
  const backend = createBackend((req, res) => {
    const isHost = req.headers.authorization === 'Bearer test-host'
    const room = { id: roomId, name: 'test', invite_code: 'test-invite', my_role: isHost ? 'master' : 'member', screening_viewers: live ? 1 : undefined }
    function json(body, status = 200) {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    switch (req.url) {
      case '/api/users/me': return json(isHost ? host : guest)
      case '/api/chatrooms': return json({ chatrooms: [room] })
      case roomPath: return json(room)
      case roomPath + '/members': return json({ members: [{ user: host, role: 'master' }, { user: admin, role: 'admin' }, { user: guest, role: 'member' }] })
      case roomPath + '/messages': return json({ messages: [] })
      case roomPath + '/call': return live ? json({ call: { id: 'active-call', participants: [{ user: host }] } }) : json({ error: 'no_active_call' }, 404)
      case roomPath + '/call/start':
      case roomPath + '/call/join':
        attempts.push({ isHost, action: req.url.split('/').at(-1) })
        return json({ error: 'unavailable' }, 503)
      default: return json({}, 404)
    }
  })
  backend.listen(0, '127.0.0.1')
  await once(backend, 'listening')
  const previous = process.env.SHIBA_API_URL
  process.env.SHIBA_API_URL = 'http://127.0.0.1:' + backend.address().port
  t.after(() => {
    backend.close()
    if (previous === undefined) delete process.env.SHIBA_API_URL
    else process.env.SHIBA_API_URL = previous
  })

  const { page, devOrigin } = await setup(t, { width: 1280, height: 840 })
  page.setDefaultTimeout(7000)
  page.setDefaultNavigationTimeout(30000)
  const cinema = page.getByRole('region', { name: 'Cinema window' })
  const card = cinema.getByRole('article', { name: 'test', exact: true })
  const title = card.getByRole('heading', { name: 'test', exact: true })
  const artwork = card.locator('.cinema-room-art')
  const people = card.getByRole('button', { name: 'People in test', exact: true })
  const waitingMessage = 'You can join once an admin starts the screening.'
  const waiting = card.getByRole('status').getByText(waitingMessage, { exact: true })

  async function openCinema(asHost) {
    await page.context().addCookies([{ name: 'shiba_access', value: asHost ? 'test-host' : 'test-guest', url: devOrigin, httpOnly: true }])
    await page.goto(devOrigin)
    await page.locator('.desk-topbar time:not(:empty)').waitFor()
    await page.getByRole('button', { name: 'Open Cinema', exact: true }).click()
    await card.waitFor()
  }

  async function checkPeople(activate) {
    await activate()
    const popover = page.getByRole('dialog', { name: 'test', exact: true })
    const member = (name, group = 'Room members') => popover.getByRole('region', { name: group })
      .getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) })
    await member('Room host', live ? 'In screening' : 'Room members').getByText('Admin', { exact: true }).waitFor()
    await member('Room admin').getByText('Admin', { exact: true }).waitFor()
    await member('Room guest').waitFor()
    assert.equal(await member('Room guest').getByText('Admin', { exact: true }).count(), 0)
    assert.equal(new URL(page.url()).pathname, '/')
    assert.equal(await waiting.count(), 0)
    await page.keyboard.press('Escape')
    await popover.waitFor({ state: 'hidden' })
  }

  async function clickVisibleArea(target) {
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  }

  const activateRoom = [() => clickVisibleArea(artwork), () => clickVisibleArea(title),
    () => title.getByRole('button').press('Enter'), () => title.getByRole('button').press('Space')]

  await openCinema(false)
  await card.getByText('Waiting for an admin', { exact: true }).waitFor()
  await checkPeople(() => people.click())
  await checkPeople(() => people.press('Enter'))
  for (const activate of activateRoom) {
    await openCinema(false)
    await activate()
    await waiting.waitFor({ timeout: 2000 })
    assert.equal(new URL(page.url()).pathname, '/')
    assert.equal(attempts.length, 0)
  }

  await cinema.getByRole('searchbox', { name: 'Search your rooms' }).focus()
  const rowTitle = cinema.getByRole('heading', { name: 'test', exact: true }).getByRole('button')
  await rowTitle.waitFor()
  await page.keyboard.press('Tab')
  assert.ok(await rowTitle.evaluate(button => button === document.activeElement))
  await page.keyboard.press('Enter')
  await cinema.getByRole('status').getByText(waitingMessage, { exact: true }).waitFor()

  for (const asHost of [true, false]) {
    live = !asHost
    await openCinema(asHost)
    await checkPeople(() => people.click())
    await checkPeople(() => people.press('Space'))
    for (const activate of activateRoom) {
      await openCinema(asHost)
      const previousAttempts = attempts.length
      await activate()
      await page.waitForURL(devOrigin + '/rooms/' + roomId)
      await cinema.getByRole('region', { name: 'Browser stream' }).waitFor()
      await page.getByRole('region', { name: 'Notifications' }).getByText('The room service is unavailable.', { exact: true }).waitFor()
      assert.deepEqual(attempts.slice(previousAttempts), [{ isHost: asHost, action: asHost ? 'start' : 'join' }])
    }
  }
})
