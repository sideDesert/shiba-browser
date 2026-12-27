import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

let origin, fixture
before(async () => { origin = await startSocialPreview(() => fixture) })
after(stopSocialPreview)

test('Lounge keeps the next draft focused across delayed send failures, retry and discard', async t => {
  fixture = { ...reset(), accepted: true }
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(15000)
  const errors = []
  const attempts = []
  page.on('pageerror', error => errors.push(error.message))
  function isSend(request) {
    const url = new URL(request.url())
    return request.method() === 'POST' && url.pathname === '/api/rooms' && url.searchParams.get('action') === 'send'
  }
  page.on('request', request => {
    if (isSend(request)) attempts.push(request.postDataJSON().content)
  })
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  const button = name => page.getByRole('button', { name, exact: true })
  const send = button('Send')
  const input = page.getByRole('textbox', { name: 'Message', exact: true })
  const alert = page.locator('.aq-compose').getByRole('alert')
  const bubble = text => page.locator('.aq-bubble').filter({ hasText: text })
  async function draft(text) {
    assert.equal(await input.inputValue(), text)
    assert.ok(await input.evaluate(field => field === document.activeElement), 'Message input lost focus')
  }

  async function delayed(control, prior, edit, fail) {
    const gate = Promise.withResolvers()
    fixture.pendingGroupSend = gate.promise
    fixture.failSend = fail
    try {
      await Promise.all([page.waitForRequest(isSend), control.click()])
      await send.and(page.locator('[aria-busy=true]')).waitFor()
      await draft(prior)
      await page.keyboard.type(edit)
      await draft(prior + edit)
      if (control === send) assert.ok(await send.isEnabled())
      else {
        assert.ok(await send.isDisabled())
        await page.keyboard.press('Enter')
        await draft(prior + edit)
      }
      const response = page.waitForResponse(r => isSend(r.request()))
      gate.resolve()
      assert.equal((await response).status(), fail ? 409 : 201)
    } finally {
      gate.resolve()
      delete fixture.pendingGroupSend
      fixture.failSend = false
    }
  }

  await page.goto(origin)
  await button('Lounge').click()
  await page.getByText('Start a conversation').waitFor()
  const first = 'Meet at eight'
  const second = 'Save two seats'
  const extra = ' near the aisle'
  const last = 'See you there'
  await input.fill(first)
  await delayed(send, '', second, true)
  await alert.filter({ hasText: first }).waitFor()
  await draft(second)
  assert.ok(await send.isDisabled())
  assert.deepEqual(attempts, [first])
  assert.equal(fixture.groupMessages.length, 0)

  await delayed(button('Retry message'), second, extra, false)
  await bubble(first).waitFor()
  await draft(second + extra)
  assert.equal(await alert.count(), 0)
  assert.deepEqual(attempts, [first, first])
  assert.equal(fixture.groupSend.content, first)

  await delayed(send, '', last, true)
  await alert.filter({ hasText: second + extra }).waitFor()
  await draft(last)
  await button('Discard message').click()
  await alert.waitFor({ state: 'hidden' })
  await draft(last)
  assert.ok(await send.isEnabled())
  await page.keyboard.press('Enter')
  await bubble(last).waitFor()
  await draft('')
  assert.deepEqual(attempts, [first, first, second + extra, last])
  assert.deepEqual(fixture.groupMessages.map(message => message.content), [last, first])
  assert.deepEqual(errors, [])
})
