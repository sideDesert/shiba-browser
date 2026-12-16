import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const host = { id: 'fab5b3bb-6d21-4f59-86b4-33d38c803bc8', display_name: 'Rowan', friend_number: 100001 }
const rooms = [
  { id: '507da48a-6177-406f-ad92-3ecfcc84e89b', name: 'Film club', my_role: 'master', invite_code: 'Films' },
  { id: '46f919f4-6a5f-47dd-bff8-5cd8356c9717', name: 'Book club', my_role: 'member', invite_code: 'Books' },
]

test('group backgrounds stay independent after changing and reloading them', async t => {
  const backend = createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname
    const room = rooms.find(room => path.startsWith('/api/chatrooms/' + room.id + '/'))
    let body
    const status = request.headers.authorization === 'Bearer test-session' ? 200 : 401
    if (path === '/api/users/me') body = host
    if (path === '/api/friends') body = { friends: [] }
    if (path === '/api/friends/requests') body = { received: [], sent: [] }
    if (path === '/api/chatrooms') body = { chatrooms: rooms }
    if (room && path.endsWith('/members')) body = { members: [{ user: host, role: room.my_role }] }
    if (room && path.endsWith('/messages')) body = { messages: [] }
    response.writeHead(body ? status : 404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body ?? {}))
  })
  backend.listen(0, '127.0.0.1')
  await once(backend, 'listening')
  t.after(() => backend.close())
  const previous = process.env.SHIBA_API_URL
  process.env.SHIBA_API_URL = 'http://127.0.0.1:' + backend.address().port
  t.after(() => {
    if (previous === undefined) delete process.env.SHIBA_API_URL
    else process.env.SHIBA_API_URL = previous
  })
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1320, height: 840 } })
  page.setDefaultTimeout(7000)
  t.after(() => page.close())
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  const legacyKey = 'shiba-chat-' + host.id
  const legacyPhoto = 'data:image/webp;base64,' + await readFile('public/assets/wallpapers/harbor-card-light.webp', 'base64')
  await page.addInitScript(({ key, photo }) => {
    if (localStorage.getItem(key + '-background')) return
    localStorage.setItem(key + '-background', 'custom')
    localStorage.setItem(key + '-photo', photo)
  }, { key: legacyKey, photo: legacyPhoto })
  const chat = page.getByRole('region', { name: 'Chat window' })
  const settings = chat.getByRole('dialog')

  async function openGroup(name) {
    await chat.getByRole('button', { name, exact: true }).click()
    return chat.getByRole('region', { name: name + ' group chat' })
  }

  async function openBackground(group) {
    await group.locator('button[aria-haspopup="dialog"]').click()
    await settings.getByRole('button', { name: 'Chat background' }).click()
  }

  async function closeBackground() {
    await page.keyboard.press('Escape')
    await settings.waitFor({ state: 'hidden' })
  }

  function background(group) {
    return group.locator('.room-chat-thread').evaluate(element => getComputedStyle(element).backgroundImage)
  }

  await page.goto(origin)
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  const filmClub = await openGroup('Film club')
  await openBackground(filmClub)
  assert.ok((await background(filmClub)).includes('rain-garden-'), 'An uncustomized group should use the default wallpaper')
  await settings.getByRole('button', { name: 'My photo', pressed: false, disabled: false }).waitFor()
  await settings.getByLabel('Choose photo').setInputFiles('public/assets/wallpapers/hillside-light.webp')
  await settings.getByRole('button', { name: 'My photo', pressed: true, disabled: false }).waitFor()
  await closeBackground()
  const customBackground = await background(filmClub)
  assert.ok(customBackground.includes('data:image/'))
  assert.ok(!customBackground.includes(legacyPhoto))

  const bookClub = await openGroup('Book club')
  await openBackground(bookClub)
  assert.ok((await background(bookClub)).includes('rain-garden-'), 'Book club should still use the default wallpaper')
  await settings.getByRole('button', { name: 'Harbor', exact: true }).click()
  await closeBackground()
  assert.ok((await background(bookClub)).includes('harbor-'))
  await openGroup('Film club')
  assert.equal(await background(filmClub), customBackground)

  await page.reload()
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  await openGroup('Book club')
  assert.ok((await background(bookClub)).includes('harbor-'))
  await openGroup('Film club')
  assert.equal(await background(filmClub), customBackground)
  const bookClubKey = legacyKey + ':wallpaper:group:' + rooms[1].id
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).photo === undefined, bookClubKey), true,
    'A preset should not copy the old photo into the group’s storage')
  await openGroup('Book club')
  await openBackground(bookClub)
  await settings.getByRole('button', { name: 'My photo', exact: true }).click()
  await closeBackground()
  assert.ok((await background(bookClub)).includes(legacyPhoto))
  await page.reload()
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  await openGroup('Book club')
  assert.ok((await background(bookClub)).includes(legacyPhoto))
  await openGroup('Film club')
  assert.equal(await background(filmClub), customBackground)
})
