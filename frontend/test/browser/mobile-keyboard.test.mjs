import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, webkit } from 'playwright-core'
import { serveFixture } from './fixture.mjs'

test('mobile keyboard forwards editing to the shared browser', async t => {
  const load = await serveFixture(t, 'keyboard', `
    import { createElement } from 'react'
    import { createRoot } from 'react-dom/client'
    import '/src/styles.css'
    import { MobileKeyboard } from '/src/features/browser/mobile-keyboard.tsx'
    const phoneLayout = '(max-width: 660px), (pointer: coarse) and (max-height: 500px) and (max-width: 960px)'
    const layout = matchMedia(phoneLayout)
    const sync = () => document.body.toggleAttribute('data-mobile', layout.matches)
    layout.addEventListener('change', sync)
    sync()
    window.keys = []
    createRoot(document.body).render(createElement(MobileKeyboard, { send: input => window.keys.push(input.data.key) }))
  `)
  for (const engine of [chromium, webkit]) {
    const page = await load(t, engine, { hasTouch: true, viewport: { width: 660, height: 800 } })
    await page.getByRole('button', { name: 'Show keyboard' }).tap()
    await page.keyboard.type('a.b')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Enter')
    assert.deepEqual(await page.evaluate(() => window.keys), ['a', '.', 'b', 'Backspace', 'Enter'])
    const shortcuts = page.getByRole('group', { name: 'Browser keys' })
    for (const name of ['Tab', 'Left arrow', 'Up arrow', 'Down arrow', 'Right arrow', 'Backspace', 'Enter']) {
      await shortcuts.getByRole('button', { name }).tap()
      assert.equal(await page.locator('textarea').evaluate(field => field === document.activeElement), true)
    }
    await page.keyboard.type('z')
    assert.deepEqual(await page.evaluate(() => window.keys.slice(5)),
      ['Tab', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'Backspace', 'Enter', 'z'])
    await page.getByRole('button', { name: 'Hide keyboard' }).tap()
    await shortcuts.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Show keyboard' }).waitFor()
    await page.setViewportSize({ width: 661, height: 800 })
    await page.locator('button').waitFor({ state: 'hidden' })
  }
})
