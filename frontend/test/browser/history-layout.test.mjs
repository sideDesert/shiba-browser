import assert from 'node:assert/strict'
import test from 'node:test'
import { prepare } from '../../scripts/perf/history.mjs'
import { signIn } from '../../scripts/preview.mjs'
import { testPage } from './fixture.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

test('long Lounge history preserves a reader across smooth scrolling, sends, resizing and search', async t => {
  const fixture = reset()
  prepare(fixture)
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  const viewport = { width: 1280, height: 800 }
  const page = await testPage(t, { viewport })
  await signIn(page, origin)
  await page.goto(origin)
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Lounge').click()
  const log = page.getByRole('log', { name: 'Messages' })
  const row = index => log.locator('[data-message-id]').nth(index)
  await row(99).waitFor()
  const latest = button('Latest messages')
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  async function bottom() {
    await latest.waitFor({ state: 'hidden' })
    await log.evaluate(el => new Promise(resolve => {
      const observer = new ResizeObserver(() => {
        observer.disconnect()
        resolve()
      })
      observer.observe(el)
    }))
    await page.waitForFunction(() => {
      const list = document.querySelector('.aq-log')
      return list.clientHeight > 0 && list.scrollHeight - list.clientHeight - list.scrollTop <= 1
    })
  }
  await bottom()
  for (let i = 0; i < 2; i++) {
    const top = await log.evaluate(el => {
      const target = el.scrollTop - 3 * el.clientHeight
      el.scrollTo({ top: target, behavior: 'smooth' })
      return target
    })
    await page.waitForFunction(top => Math.abs(document.querySelector('.aq-log').scrollTop - top) <= 1, top)
  }

  const read = () => log.evaluate(el => {
    const row = Array.from(el.children).find(item => item.offsetTop + item.offsetHeight > el.scrollTop + 1)
    return { id: row.dataset.messageId, offset: row.offsetTop - el.scrollTop, width: el.clientWidth }
  })
  const input = page.getByRole('textbox', { name: 'Message', exact: true })
  async function scrollBack() {
    const delta = await log.evaluate(el => el.children[42].offsetTop + 3 - el.scrollTop)
    await log.hover()
    await page.mouse.wheel(0, delta)
    await page.waitForFunction(() => {
      const list = document.querySelector('.aq-log')
      return Math.abs(list.children[42].offsetTop + 3 - list.scrollTop) <= 1
    })
    await settle()
  }
  async function checkReader(anchor) {
    await settle()
    const result = await read()
    assert.equal(result.id, anchor.id)
    assert.ok(Math.abs(result.offset - anchor.offset) <= 1)
  }
  await log.press('End')
  await bottom()
  await settle()
  await input.fill('First send')
  for (let i = 0; i < 3; i++) {
    const next = 'Next message ' + i
    const gate = Promise.withResolvers()
    fixture.pendingGroupSend = gate.promise
    fixture.messageTime = new Date(Date.UTC(2026, 1, 1, 0, i)).toISOString()
    let pending
    try {
      await button('Send').click()
      await button('Send').and(page.locator('[aria-busy=true]')).waitFor()
      await page.keyboard.type(next)
      await input.evaluate(el => el.setSelectionRange(1, 5, 'backward'))
      if (i !== 1) {
        await scrollBack()
        pending = await read()
        assert.equal(pending.id, await row(42).getAttribute('data-message-id'))
      }
    } finally {
      gate.resolve()
      delete fixture.pendingGroupSend
    }
    await row(100 + i).waitFor({ state: 'attached' })
    if (pending) {
      await checkReader(pending)
      await latest.waitFor()
    } else await bottom()
    assert.deepEqual(await input.evaluate(el => [el.value, el === document.activeElement, el.selectionStart, el.selectionEnd, el.selectionDirection]),
      [next, true, 1, 5, 'backward'])
  }
  await input.fill('')
  await latest.click()
  await bottom()
  await scrollBack()
  const anchor = await read()
  for (const size of [{ width: 730, height: 520 }, viewport]) {
    await page.setViewportSize(size)
    await page.waitForFunction(({ width, original }) => {
      const el = document.querySelector('.aq-log')
      return original ? el.clientWidth === width : el.clientWidth !== width
    }, { width: anchor.width, original: size === viewport })
    await checkReader(anchor)
  }
  await button('New Chat').click()
  await button('Search this chat').click()
  await page.getByRole('textbox', { name: 'Search this chat' }).fill('intermission')
  await page.getByText('1/2', { exact: true }).waitFor()
  await button('Older').click()
  await page.getByText('2/2', { exact: true }).waitFor()
  await page.waitForFunction(() => {
    const list = document.querySelector('.aq-log')
    const target = list.children[18]
    return target.offsetTop >= list.scrollTop && target.offsetTop + target.offsetHeight <= list.scrollTop + list.clientHeight
  })
  const reply = row(18).getByRole('button', { name: 'Reply to You' })
  await reply.focus()
  await reply.press('Enter')
  await button('Cancel reply').waitFor()
  assert.ok(await input.evaluate(el => document.activeElement === el))
})
