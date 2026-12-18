import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { friend, match, reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

let browser
let origin
let fixture

before(async () => {
  origin = await startSocialPreview(() => fixture)
  browser = await chromium.launch()
})

after(async () => {
  if (browser) await browser.close()
  await stopSocialPreview()
})

for (const width of [1320, 390]) {
  test('Chat replies, mentions, actions and drafts at ' + width, async t => {
    const parent = { id: crypto.randomUUID(), user_id: match.id, user: match, content: 'What time?', created_at: '2026-01-01T00:00:00Z' }
    fixture = { ...reset(), accepted: true, groupMessages: [parent],
      messages: [{ id: crypto.randomUUID(), userId: friend.id, author: 'Aya', content: 'Tonight?', createdAt: parent.created_at }] }
    const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: width === 390 })
    page.setDefaultTimeout(4500)
    t.after(() => page.close())
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
    await page.goto(origin)
    await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
    const chat = page.getByRole('region', { name: 'Chat window' })
    const button = name => chat.getByRole('button', { name, exact: true })
    const back = async () => {
      if (await button('Back to conversations').isVisible()) await button('Back to conversations').click()
    }
    const box = chat.getByRole('textbox', { name: 'Message' })
    await button('Film club').click()
    const wallpaper = chat.locator('.room-chat-pane')
    const layout = () => Promise.all([wallpaper, chat.locator('.room-chat-thread'), box].map(node => node.boundingBox()))
    const initialBounds = await layout()
    assert.notEqual(await wallpaper.evaluate(node => getComputedStyle(node).backgroundImage), 'none')
    const bubble = chat.locator('.shiba-message-body').first()
    if (width === 390) {
      const touch = await page.context().newCDPSession(page)
      const bounds = await bubble.boundingBox()
      const point = { x: bounds.x + 12, y: bounds.y + 12 }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
      await page.waitForTimeout(550)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else await bubble.click({ button: 'right' })
    const reply = page.getByRole('menuitem', { name: 'Reply' })
    await reply.waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/shiba-action-' + width + '.png' })
    await reply.click()
    const cancel = button('Cancel reply')
    await cancel.hover()
    assert.deepEqual(await layout(), initialBounds)
    const preview = await chat.locator('.reply-preview').boundingBox()
    const input = await chat.locator('.room-chat-footer .shiba-input-action').boundingBox()
    const cancelBounds = await cancel.boundingBox()
    assert.equal(preview.y + preview.height, input.y)
    assert.equal(preview.x - input.x, 12)
    assert.equal(input.width - preview.width, 24)
    assert.equal(preview.height, 34)
    assert.ok(cancelBounds.width >= 44)
    assert.ok(await cancel.evaluate(button => {
      const { x, bottom, width } = button.getBoundingClientRect()
      return [1, 43].every(offset => button.contains(document.elementFromPoint(x + width / 2, bottom - offset)))
    }))
    assert.equal(cancelBounds.x + cancelBounds.width, preview.x + preview.width)
    assert.equal(await cancel.evaluate(node => getComputedStyle(node).backgroundClip), 'padding-box')
    await box.focus()
    await box.fill('🍿 @Mi')
    await chat.getByRole('option', { name: 'Mika' }).waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await chat.screenshot({ path: '/tmp/shiba-mention-' + width + '.png' })
    if (width === 390) await chat.getByRole('option', { name: 'Mika' }).tap()
    else await box.press('Enter')
    assert.equal(await box.inputValue(), '🍿 @Mika ')
    await back()
    await button('Aya').click()
    await button('Reply to Aya').click()
    await box.fill('Yes')
    await back()
    await button('Film club').click()
    assert.equal(await box.inputValue(), '🍿 @Mika ')
    fixture.failSend = true
    await box.press('Enter')
    await chat.getByText('Try again.', { exact: true }).waitFor()
    assert.equal(await box.inputValue(), '🍿 @Mika ')
    await button('Cancel reply').waitFor()
    fixture.failSend = false
    await box.press('Enter')
    await chat.locator('.quoted-message').waitFor()
    assert.equal(fixture.groupSend.replyToId, parent.id)
    assert.deepEqual(fixture.groupSend.mentions, [{ userId: match.id, name: 'Mika', start: 3 }])
    assert.equal(await chat.locator('mark').innerText(), '@Mika')
    const own = chat.locator('.room-chat-entry[data-own]').last()
    const arrow = await own.locator('.message-reply').boundingBox()
    const body = await own.locator('.shiba-message-body').boundingBox()
    assert.ok(Math.abs(body.x - arrow.x - arrow.width) < 9)
    if (width === 390) assert.ok(arrow.width >= 44 && arrow.height >= 44)
    await chat.locator('.quoted-message').click()
    await chat.locator('[data-highlight]').waitFor()
    if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await chat.screenshot({ path: '/tmp/shiba-sent-' + width + '.png' })
    await back()
    await button('Aya').click()
    assert.equal(await box.inputValue(), 'Yes')
    const pending = Promise.withResolvers()
    await page.route('**/*', async route => {
      if (route.request().method() === 'POST') await pending.promise
      await route.continue()
    })
    try {
      await button('Send message').click()
      await chat.getByText('Sending message…').waitFor({ state: 'attached' })
      assert.deepEqual(await layout(), initialBounds)
    } finally {
      pending.resolve()
    }
    await chat.getByText('Yes', { exact: true }).waitFor()
    assert.equal(fixture.directSend.replyToId, fixture.messages[0].id)
  })
}

test('mobile chat keeps the composer and reading position when the viewport shrinks', async t => {
  fixture = { ...reset(), accepted: true, messages: Array.from({ length: 45 }, (_, i) => ({
    id: crypto.randomUUID(), author: 'Aya', userId: friend.id, content: 'Message ' + i,
    createdAt: new Date(1700000000000 + i * 1000).toISOString(),
  })) }
  const page = await browser.newPage({ viewport: { width: 390, height: 840 }, hasTouch: true })
  page.setDefaultTimeout(4000)
  t.after(() => page.close())
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin)
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  await page.getByRole('button', { name: 'Aya', exact: true }).click()
  const log = page.getByRole('log', { name: 'Room messages' })
  await log.getByText('Message 44').waitFor()
  const box = page.getByRole('textbox', { name: 'Message', exact: true })
  await box.focus()
  await page.setViewportSize({ width: 390, height: 460 })
  await page.waitForFunction(() => {
    const log = document.querySelector('.room-chat-scroll')
    return !document.querySelector('.desk-main > nav').getClientRects().length && log.scrollHeight - log.scrollTop - log.clientHeight < 3
  }, null, { timeout: 3000 })
  const field = await box.boundingBox()
  assert.ok(field.y + field.height <= 460)
  const latest = log.locator('.shiba-message-body').last()
  const beforeReply = await latest.boundingBox()
  await log.locator('.message-reply').last().click()
  const preview = page.locator('.reply-preview')
  await preview.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)))
  assert.deepEqual(await latest.boundingBox(), beforeReply)
  assert.ok(beforeReply.y + beforeReply.height <= (await preview.boundingBox()).y)
  await page.getByRole('button', { name: 'Cancel reply' }).click()
  await log.evaluate(node => { node.scrollTop = 200 })
  await page.waitForFunction(() => document.querySelector('.room-chat-scroll').scrollTop === 200)
  await page.setViewportSize({ width: 390, height: 840 })
  await page.waitForFunction(() => document.querySelector('.room-chat-scroll').clientHeight > 400)
  assert.equal(await log.evaluate(node => node.scrollTop), 200)
})

test('chat follows a panned mobile keyboard and restores the workspace on dismissal', async t => {
  fixture = { ...reset(), accepted: true }
  const page = await browser.newPage({ viewport: { width: 402, height: 874 }, hasTouch: true, isMobile: true, colorScheme: 'dark' })
  t.after(() => page.close())
  page.setDefaultTimeout(4500)
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin)
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click()
  await page.getByRole('button', { name: 'Aya', exact: true }).click()
  const box = page.getByRole('textbox', { name: 'Message', exact: true })
  const send = page.getByRole('button', { name: 'Send message', exact: true })
  const grip = page.locator('[data-app="chat"] [data-resize-handle="se"]')
  await box.tap()
  await box.fill('Testing the keyboard')
  const target = await send.boundingBox()
  const handle = await grip.isVisible() ? await grip.boundingBox() : null
  if (handle) assert.ok(target.x + target.width <= handle.x || target.y + target.height <= handle.y)
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { configurable: true, value: 390 })
    visualViewport.dispatchEvent(new Event('resize'))
    Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 318 })
    visualViewport.dispatchEvent(new Event('scroll'))
  })
  await page.waitForFunction(() => document.querySelector('.desk-shell').getBoundingClientRect().top === 318)
  const field = await box.boundingBox()
  const header = await page.locator('.chat-inbox-header').boundingBox()
  assert.ok(header.y >= 318 && header.y < 330)
  const composer = await page.locator('.room-chat-footer .shiba-input-action').boundingBox()
  assert.equal(708 - composer.y - composer.height, 6)
  assert.ok(field.y + field.height <= 708 && field.y > 620)
  assert.ok(await box.evaluate(node => node === document.activeElement))
  if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/chat-ux/' + browser.browserType().name() + '-keyboard.png', clip: { x: 0, y: 318, width: 402, height: 390 } })
  await page.evaluate(() => {
    delete visualViewport.offsetTop
    delete visualViewport.height
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await page.waitForFunction(() => document.querySelector('.desk-shell').getBoundingClientRect().top === 0)
  assert.equal(await box.inputValue(), 'Testing the keyboard')
  assert.ok((await box.boundingBox()).y > 708)
})
