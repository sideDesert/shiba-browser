import test from 'node:test'
import assert from 'node:assert/strict'
import { checkTouchTarget } from './touch-target.mjs'

export function loungeNavigationTests(session) {
  test('folded phone chat keeps a full touch target and opens the selected conversation', async t => {
    const { page, open, button, input, fixture } = await session(t, true)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 402, height: 874 })
    const name = 'Film club with a long conversation title'
    fixture.room.name = name
    await open()
    const title = button(name)
    await title.tap()
    assert.equal(await title.getAttribute('aria-expanded'), 'false')
    await checkTouchTarget(title)
    await page.setViewportSize({ width: 320, height: 568 })
    await checkTouchTarget(title)
    const arrow = await title.locator('svg').boundingBox()
    const label = await title.getByText(name).boundingBox()
    assert.ok(arrow.x + arrow.width <= label.x)
    await title.tap()
    await checkTouchTarget(input)
    await title.tap()
    await button('New Chat').tap()
    const dialog = page.getByRole('dialog')
    const current = dialog.getByRole('button', { name, exact: true })
    const next = dialog.getByRole('button', { name: 'Aya', exact: true })
    await checkTouchTarget(current)
    await checkTouchTarget(next)
    assert.equal(await current.getAttribute('aria-pressed'), 'true')
    assert.equal(await current.evaluate(el => getComputedStyle(el).fontSize), '16px')
    const search = await dialog.locator('label').first().boundingBox()
    const first = await current.boundingBox()
    const second = await next.boundingBox()
    assert.ok(Math.abs(first.y - search.y - search.height) < 1)
    assert.ok(Math.abs(second.y - first.y - first.height) < 1)
    await next.tap()
    await button('Aya').waitFor()
    await checkTouchTarget(input)
  })
}
