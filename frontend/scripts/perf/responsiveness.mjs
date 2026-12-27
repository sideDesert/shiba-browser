import assert from 'node:assert/strict'
import { match, requestId } from '../../test/browser/social-preview.mjs'
import { prepare as history } from './history.mjs'

export function prepare(fixture) {
  history(fixture)
  fixture.messageTime = '2026-01-07T12:00:00Z'
}

async function settings({ page, step, button, touch }) {
  const open = () => button('Settings')[touch ? 'tap' : 'click']()
  const desktop = page.locator('.hibari-console[data-open=false]:not([data-moving]) .sv-shutter:not([inert]) ' +
    '.desktop-dock button[aria-label=Settings][aria-pressed=false]')
  const closed = async () => {
    await desktop.waitFor()
    assert.equal(await page.locator('.sv-back[aria-hidden=true] :focus').count(), 0)
  }

  for (const target of ['preparation', 'travel']) {
    await step('busy-cancel-' + target, async () => {
      await page.evaluate(() => {
        document.addEventListener('keydown', event => {
          if (event.key !== 'Escape') return
          const shell = document.querySelector('.hibari-console')
          const slide = shell.querySelector('.sv-shutter').getAnimations()[0]
          const phase = shell.dataset.open !== 'true' ? 'preparation'
            : !slide || slide.playState === 'finished' ? 'settled'
            : !slide.currentTime ? 'pending'
            : slide.currentTime < 820 ? 'travel' : 'braking-complete'
          window.shibaBench.note('escape-' + phase)
        }, { capture: true, once: true })
      })
      await open()
      if (target === 'travel') {
        await page.waitForFunction(() => {
          const panel = document.querySelector('.hibari-console[data-open=true]')
          if (!panel) return false
          const slide = panel.querySelector('.sv-shutter').getAnimations()[0]
          return (slide && slide.currentTime > 0) || !panel.hasAttribute('data-moving')
        })
      }
      await page.keyboard.press('Escape')
      await closed()
    })
  }

  await step('busy-reopen-and-dial', async () => {
    await open()
    await page.locator('.sv-back[aria-hidden=false] .rig-wheel:not([inert])').waitFor()
    await page.getByLabel('Settings dial', { exact: true }).press('ArrowRight')
    await page.getByRole('textbox', { name: 'Display name' }).waitFor()
  })
  await step('busy-return', async () => {
    await page.keyboard.press('Escape')
    await closed()
  })
}

async function lounge({ page, step, button, touch, fixture }) {
  const press = locator => locator[touch ? 'tap' : 'click']()
  const input = page.getByRole('textbox', { name: 'Message', exact: true })
  const log = page.getByRole('log', { name: 'Messages', exact: true })
  const alert = page.locator('.aq-compose').getByRole('alert')
  const count = fixture.groupMessages.length
  const first = 'save me a seat'
  const queued = 'near the aisle'
  const next = 'by the screen'
  const attempts = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.pathname === '/api/rooms' && url.searchParams.get('action') === 'send') {
      attempts.push(request.postDataJSON().content)
    }
  })
  const draft = async expected => {
    const state = await input.evaluate(field => [field.value, field.selectionStart, field.selectionEnd])
    assert.deepEqual(state, [expected, expected.length, expected.length])
  }
  await step('busy-history-open', async () => {
    await press(button('Lounge'))
    await log.locator('[data-message-id="' + fixture.groupMessages[0].id + '"]').waitFor()
    assert.equal(await log.locator('[data-message-id]').count(), count)
    await press(input)
  })
  await step('busy-type-burst', async () => {
    await page.keyboard.type(first)
    await draft(first)
  })
  await step('busy-send-failure', async () => {
    fixture.failSend = true
    await page.keyboard.press('Enter')
    await alert.waitFor()
    fixture.failSend = false
    await draft(first)
    assert.deepEqual(attempts, [first])
    assert.equal(fixture.groupMessages.length, count)
    assert.ok(await button('Send').isEnabled())
  })

  const gate = Promise.withResolvers()
  const sending = url => url.pathname === '/api/rooms' && url.searchParams.get('action') === 'send'
  const hold = async route => {
    await gate.promise
    await route.continue()
  }
  const webkit = page.context().browser().browserType().name() === 'webkit'
  if (webkit) {
    await page.evaluate(() => {
      const original = window.fetch
      const gate = Promise.withResolvers()
      window.heldSends = 0
      window.releaseSend = () => {
        window.fetch = original
        gate.resolve()
      }
      window.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input, location.href)
        if (url.pathname === '/api/rooms' && url.searchParams.get('action') === 'send') {
          window.heldSends++
          await gate.promise
        }
        return original(input, init)
      }
    })
  } else await page.route(sending, hold)
  const release = async () => {
    if (webkit) await page.evaluate(() => window.releaseSend())
    else gate.resolve()
  }
  try {
    await step('busy-retry', async () => {
      await press(button('Send'))
      await alert.waitFor({ state: 'hidden' })
      await page.getByRole('button', { name: 'Send', exact: true, disabled: true }).waitFor()
      assert.ok(await input.isEditable())
      await input.evaluate(field => window.shibaBench.note(field.value ? 'pending-retained' : 'pending-cleared'))
    })
    await step('busy-type-pending', async () => {
      await input.focus()
      await input.selectText()
      await page.keyboard.type(queued, { delay: 50 })
      await draft(queued)
      assert.ok(await button('Send').isEnabled())
      await page.keyboard.press('Enter')
      await draft('')
      assert.ok(await button('Send').isDisabled())
      await page.keyboard.press('Enter')
      await page.keyboard.type(next)
      await draft(next)
      if (webkit) {
        assert.equal(await page.evaluate(() => window.heldSends), 1)
        assert.deepEqual(attempts, [first])
      } else assert.deepEqual(attempts, [first, first])
    })
    await step('busy-acknowledge', async () => {
      await release()
      await log.locator('.aq-bubble').filter({ hasText: first }).waitFor()
      await log.locator('.aq-bubble').filter({ hasText: queued }).waitFor()
      assert.deepEqual(attempts, [first, first, queued])
      await draft(next)
      assert.ok(await button('Send').isEnabled())
      assert.equal(fixture.groupMessages.length, count + 2)
      assert.deepEqual(fixture.groupMessages.slice(0, 2).map(row => row.content), [queued, first])
    })
  } finally {
    await release()
    if (!webkit) await page.unroute(sending, hold)
  }

  await step('busy-unchanged-polls', async () => {
    const response = async match => {
      const result = await page.waitForResponse(r => r.request().method() === 'GET' && match(new URL(r.url())))
      if (result.status() === 304) {
        const tag = await result.headerValue('etag')
        assert.ok(tag)
        assert.equal(await result.request().headerValue('if-none-match'), tag)
        return { tag }
      }
      assert.equal(result.status(), 200)
      return { tag: await result.headerValue('etag'), data: await result.json() }
    }
    const poll = () => Promise.all([
      response(url => url.pathname === '/api/notifications' && !url.search),
      response(url => url.pathname === '/api/rooms' && url.searchParams.get('action') === 'history'),
    ])
    const initial = await poll()
    const repeated = await poll()
    assert.deepEqual(repeated[0], initial[0])
    for (const result of [initial[1], repeated[1]]) {
      if (result.data) assert.equal(result.data.length, count + 2)
    }
    if (initial[1].tag) assert.equal(repeated[1].tag, initial[1].tag)
    else assert.deepEqual(repeated[1].data, initial[1].data)
    assert.equal(await log.locator('[data-message-id]').count(), count + 2)
    await draft(next)
  })
  await step('busy-changed-poll', async () => {
    fixture.groupMessages.unshift({
      id: requestId, user_id: match.id, user: match, content: 'Seats reserved.',
      created_at: '2026-01-07T12:01:00Z',
    })
    await log.locator('[data-message-id="' + requestId + '"]').waitFor()
    await draft(next)
    assert.deepEqual(attempts, [first, first, queued])
  })
  await step('busy-type-after-poll', async () => {
    await page.keyboard.type(' please')
    await draft(next + ' please')
  })
}

export async function explore(context) {
  await settings(context)
  await lounge(context)
}
