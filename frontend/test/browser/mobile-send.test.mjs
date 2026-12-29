import { mutedPage } from '../../scripts/muted-page.mjs'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium, webkit } from 'playwright-core'
import { friend, reset, roomId, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

let origin, fixture
before(async () => { origin = await startSocialPreview(() => fixture) })
after(stopSocialPreview)

function watchKeyboard(field) {
  const viewport = visualViewport
  const trace = []
  const send = field.form.querySelector('[aria-label="Send"]')
  const timings = []
  let held
  const events = PerformanceObserver.supportedEntryTypes.includes('event')
  if (events) {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (entry.name !== 'click' && entry.name !== 'pointerdown') continue
        const row = timings.find(item => Math.abs(item[entry.name] - entry.startTime) < 2)
        if (row) row[entry.name + 'Event'] = {
          delayMs: entry.processingStart - entry.startTime,
          durationMs: entry.duration,
        }
      }
    }).observe({ type: 'event', durationThreshold: 16 })
  }
  function observeFeedback(row) {
    const observer = new MutationObserver(() => {
      if (send.getAttribute('aria-busy') !== 'true' || field.value !== '') return
      observer.disconnect()
      row.busyAndClearMs = performance.now() - row.pointerdown
      requestAnimationFrame(() => {
        const indicator = [...send.querySelectorAll('span')].find(el => el.textContent === '…')
        const rect = indicator && indicator.getBoundingClientRect()
        const x = rect && rect.left + rect.width / 2
        const y = rect && rect.top + rect.height / 2
        row.visible = Boolean(rect && rect.width && rect.height && x >= 0 && x < viewport.width &&
          y >= 0 && y < viewport.height && getComputedStyle(indicator).visibility === 'visible' && field.value === '')
        row.frameMs = performance.now() - row.pointerdown
        requestAnimationFrame(() => { row.paintProxyMs = performance.now() - row.pointerdown })
      })
    })
    observer.observe(send, { attributes: true, attributeFilter: ['aria-busy'] })
  }
  function log(event) {
    const target = event.target
    const name = target === viewport ? 'viewport' : target === field ? 'input' : send.contains(target) ? 'send' : target.tagName
    if (held && name === 'send' && event.isTrusted) {
      const stamp = event.timeStamp > 1e12 ? event.timeStamp - performance.timeOrigin : event.timeStamp
      if (event.type === 'pointerdown') {
        held.pointerdown = stamp
        observeFeedback(held)
      }
      if (event.type === 'click') {
        held.click = stamp
        held.clickMs = stamp - held.pointerdown
        held = null
      }
    }
    const row = [event.type, name, event.isTrusted, Math.round(viewport.height),
      Math.round(send.getBoundingClientRect().top), send.disabled, field.isConnected]
    trace.push(row)
  }
  for (const type of ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel',
    'mousedown', 'blur', 'focus', 'click', 'submit']) document.addEventListener(type, log, true)
  viewport.addEventListener('resize', log)
  window.keyboard = {
    field, trace, events, timings,
    arm(failure) {
      held = { failure }
      timings.push(held)
    },
    show() {
      Object.defineProperty(viewport, 'height', { value: 376, configurable: true })
      viewport.dispatchEvent(new Event('resize'))
    },
  }
  field.addEventListener('blur', () => {
    delete viewport.height
    viewport.dispatchEvent(new Event('resize'))
  })
  window.keyboard.show()
}

for (const [engine, browserType] of [['Chromium', chromium], ['WebKit', webkit]]) {
  for (const direct of [false, true]) {
    test(engine + (direct ? ' direct' : ' group') + ' sends once per tap without dismissing the keyboard', async t => {
      fixture = { ...reset(), accepted: true }
      const browser = await browserType.launch()
      const page = await mutedPage(browser, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
      t.after(async () => {
        try {
          const trace = await page.evaluate(() => window.keyboard && window.keyboard.trace)
          if (trace) {
            t.diagnostic(JSON.stringify(trace))
            const feedback = await page.evaluate(() => ({
              eventTimingAvailable: window.keyboard.events,
              heldSends: window.keyboard.timings,
            }))
            t.diagnostic(JSON.stringify({ engine, direct, ...feedback }))
          }
        } finally {
          await browser.close()
        }
      })
      page.setDefaultTimeout(30000)
      await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
      const attempts = []
      const errors = []
      const isSend = request => {
        const url = new URL(request.url())
        return request.method() === 'POST' && url.pathname === '/api/rooms' &&
          ['send', 'direct-send'].includes(url.searchParams.get('action'))
      }
      page.on('request', request => {
        if (!isSend(request)) return
        const params = new URL(request.url()).searchParams
        const body = request.postDataJSON()
        attempts.push([params.get('action'), params.get(direct ? 'peer' : 'room'), body.content, body.replyToId])
      })
      page.on('pageerror', error => errors.push(error.name))
      const button = name => page.getByRole('button', { name, exact: true })
      const field = page.getByRole('textbox', { name: 'Message', exact: true })
      const send = button('Send')
      const rows = direct ? fixture.messages : fixture.groupMessages
      const pending = direct ? 'pendingDirectSend' : 'pendingGroupSend'
      const failure = direct ? 'failDirectSend' : 'failSend'
      const channel = direct ? ['direct-send', friend.id] : ['send', roomId]
      await page.goto(origin)
      await button('Lounge').tap()
      if (direct) {
        await button('New Chat').tap()
        await page.getByRole('dialog').getByRole('button', { name: 'Aya', exact: true }).tap()
      }
      await page.getByText('Start a conversation').waitFor()
      await field.tap()
      await field.evaluate(watchKeyboard)
      async function draft(value) {
        assert.equal(await field.inputValue(), value)
        assert.ok(await field.isEditable())
        assert.ok(await field.evaluate(el => el === window.keyboard.field && document.activeElement === el &&
          visualViewport.height === 376 && !window.keyboard.trace.some(([type, name]) => type === 'blur' && name === 'input')),
        'The composer blurred, remounted or lost keyboard space')
      }
      async function tap(control) {
        await page.locator('.desktop-dock').waitFor({ state: 'hidden' })
        assert.ok(await control.isEnabled())
        const count = attempts.length
        const sent = page.waitForRequest(isSend, { timeout: 15000 })
        await Promise.all([sent, control.tap()])
        assert.equal(attempts.length, count + 1)
      }
      const first = 'First message'
      const second = 'Second message'
      const third = 'Another draft'
      assert.ok(await send.isDisabled())
      await page.keyboard.type(first)
      await draft(first)
      async function sendWhileTyping(next, fail = false) {
        const sending = await field.inputValue()
        const gate = Promise.withResolvers()
        fixture[pending] = gate.promise
        fixture[failure] = fail
        try {
          await page.evaluate(failure => window.keyboard.arm(failure), fail)
          await tap(send)
          await send.and(page.locator('[aria-busy=true]')).waitFor()
          await draft('')
          assert.equal(await field.getAttribute('placeholder'), 'Sending “' + sending + '”')
          await page.waitForFunction(() => window.keyboard.timings.at(-1).frameMs !== undefined)
          const result = await page.evaluate(() => window.keyboard.timings.at(-1))
          assert.ok(Number.isFinite(result.clickMs), 'Missing trusted Send pointerdown or click')
          assert.ok(result.visible, 'Busy indicator or empty draft missing in the first frame')
          await page.keyboard.type(next)
          await draft(next)
          assert.ok(await send.isEnabled())
          if (fail) {
            const count = attempts.length
            await button('Reply to You').first().tap()
            await button('Cancel reply').waitFor()
            await send.tap()
            await draft('')
            assert.equal(await field.getAttribute('placeholder'), 'Queued “' + next + '”')
            if (process.env.SHIBA_CAPTURE_DIR) {
              await page.screenshot({ path: process.env.SHIBA_CAPTURE_DIR + '/' + engine + (direct ? '-dm' : '-group') + '-queued.png', scale: 'css' })
            }
            await button('Cancel reply').waitFor({ state: 'hidden' })
            assert.ok(await send.isDisabled())
            const box = await send.boundingBox()
            await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
            await page.keyboard.press('Enter')
            await page.keyboard.insertText('Keep this draft')
            await draft('Keep this draft')
            assert.equal(attempts.length, count)
          }
          await page.waitForFunction(() => window.keyboard.timings.at(-1).paintProxyMs !== undefined)
        } finally {
          gate.resolve()
          delete fixture[pending]
        }
      }
      await sendWhileTyping(second)
      assert.deepEqual(attempts, [[...channel, first, undefined]])
      await page.locator('.aq-bubble').filter({ hasText: first }).waitFor()
      await draft(second)
      assert.equal(rows.length, 1)
      const replyId = rows[0].id
      await button('Reply to You').tap()
      await button('Cancel reply').waitFor()
      await draft(second)
      await tap(send)
      const reply = page.locator('.aq-bubble').filter({ hasText: second })
      await reply.locator('blockquote').filter({ hasText: first }).waitFor()
      await draft('')
      assert.equal(rows.length, 2)
      assert.deepEqual(attempts, [[...channel, first, undefined], [...channel, second, replyId]])
      await page.keyboard.type(third)
      const last = 'After retry'
      await sendWhileTyping(last, true)
      const retry = button('Retry message')
      await retry.waitFor()
      await draft('Keep this draft')
      assert.equal(attempts.length, 3)
      fixture[failure] = false
      await retry.tap()
      await page.locator('.aq-bubble').filter({ hasText: last }).locator('blockquote').filter({ hasText: first }).waitFor()
      await draft('Keep this draft')
      assert.deepEqual(attempts.slice(2), [[...channel, third, undefined], [...channel, third, undefined], [...channel, last, replyId]])
      assert.deepEqual((direct ? rows : rows.toReversed()).map(row => row.content), [first, second, third, last])
      assert.ok(await send.isEnabled())
      if (!direct) {
        const menu = button('Message options').last()
        for (let i = 0; i < 2; i++) {
          await menu.tap()
          assert.equal(await menu.getAttribute('aria-expanded'), 'true')
          await draft('Keep this draft')
          await button('Cancel').tap()
          await draft('Keep this draft')
          assert.equal(await menu.getAttribute('aria-expanded'), 'false')
        }
        assert.equal(await field.inputValue(), 'Keep this draft')
      }
      assert.deepEqual(errors, [])
    })
  }
}
