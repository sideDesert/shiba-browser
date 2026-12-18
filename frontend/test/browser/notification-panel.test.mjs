import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { friend, requestId, reset, roomId, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

test('Stacks clear and undo leave unread counts and pending requests alone', async t => {
  const fixture = reset()
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  for (const width of [1280, 390, 320]) {
    await t.test(width + 'px', async t => {
      const group = { kind: 'group', target: roomId, name: 'Film club', author: 'Mika' }
      const alerts = [
        { ...group, preview: 'Starting in five!' },
        { kind: 'request', target: friend.id, name: 'Aya', author: 'Aya', preview: '', id: requestId },
        { ...group, author: 'Leo', preview: 'Can we keep subtitles on?' },
        { ...group, preview: 'Which version should we watch?' },
      ].map((item, i) => ({ invite: false, id: crypto.randomUUID(), createdAt: new Date(Date.now() - i * 60000).toISOString(), ...item }))
      let visible = alerts
      let previous
      let batch
      const commands = []
      fixture.onNotifications = (url, method, body, json) => {
        if (method === 'POST') {
          commands.push(body)
          if (body.action === 'undo' && body.id === batch) {
            visible = previous
            return json(null, 204)
          }
          if (body.action !== 'dismiss') return json({}, 400)
          previous = visible
          batch = crypto.randomUUID()
          visible = visible.filter(item => body.scope === 'item' ? item.id !== body.id : body.scope === 'stack' && item.kind !== body.kind)
          return json({ batch })
        }
        if (url.searchParams.has('panel')) return json(visible)
        return json(alerts.slice(0, 2).map(item => ({ ...item, count: item.kind === 'request' ? 1 : 3,
          visible: visible.filter(other => other.kind === item.kind).length, invites: 0, latestInvite: false })))
      }
      const page = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: width < 660, colorScheme: width === 390 ? 'light' : 'dark' })
      t.after(() => page.close())
      page.setDefaultTimeout(4500)
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
      await page.goto(origin)
      const button = name => page.getByRole('button', { name, exact: true })
      const bell = button('Notifications')
      const panel = page.locator('.notification-panel')
      await bell.getByText('4').waitFor()
      await bell.click()
      await panel.getByText('Starting in five!').waitFor()
      await page.waitForTimeout(300)
      if (process.env.SHIBA_SOCIAL_SCREENSHOTS) await page.screenshot({ path: '/tmp/stacks-' + width + '.png' })
      const box = await panel.boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.y + box.height <= 800)
      await panel.locator('[aria-expanded=false]').click()
      await button('Dismiss notification from Leo').click()
      await bell.getByText('3').waitFor()
      await page.reload()
      await bell.getByText('3').waitFor()
      await bell.click()
      await button('Clear Film club').click()
      await bell.getByText('1').waitFor()
      await button('Clear all').click()
      await panel.getByText('You’re all caught up').waitFor()
      await page.locator('[aria-label="Open Chat"][aria-description="3 unread"]').waitFor()
      await page.locator('[aria-label="Open Friends"][aria-description="1 pending friend request"]').waitFor()
      await button('Undo').click()
      await panel.getByText('Sent you a friend request.').waitFor()
      await page.keyboard.press('Escape')
      await panel.waitFor({ state: 'hidden' })
      await bell.click()
      await panel.getByText('Sent you a friend request.').click()
      await button('Accept request from Aya').waitFor()
      assert.deepEqual(commands.map(c => c.scope ?? c.action), ['item', 'stack', 'all', 'undo'])
      assert.deepEqual(errors, [])
    })
  }
})
