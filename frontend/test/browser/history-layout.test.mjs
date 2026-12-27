import assert from 'node:assert/strict'
import test from 'node:test'
import { prepare } from '../../scripts/perf/history.mjs'
import { signIn } from '../../scripts/preview.mjs'
import { testPage } from './fixture.mjs'
import { reset, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

test('long Lounge history preserves a reader across smooth scrolling, resizing and search', async t => {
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
  await page.waitForFunction(() => {
    const list = document.querySelector('.aq-log')
    return list.clientHeight > 0 && list.scrollHeight - list.clientHeight - list.scrollTop <= 1
  })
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
  await row(42).evaluate(el => { el.parentElement.scrollTop = el.offsetTop + 3 })
  await page.waitForFunction(() => {
    const list = document.querySelector('.aq-log')
    return Math.abs(list.children[42].offsetTop + 3 - list.scrollTop) <= 1
  })
  const anchor = await read()
  for (const size of [{ width: 730, height: 520 }, viewport]) {
    await page.setViewportSize(size)
    await page.waitForFunction(({ width, original }) => {
      const el = document.querySelector('.aq-log')
      return original ? el.clientWidth === width : el.clientWidth !== width
    }, { width: anchor.width, original: size === viewport })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const result = await read()
    assert.equal(result.id, anchor.id)
    assert.ok(Math.abs(result.offset - anchor.offset) <= 1)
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
  assert.ok(await page.getByRole('textbox', { name: 'Message', exact: true }).evaluate(el => document.activeElement === el))
})
