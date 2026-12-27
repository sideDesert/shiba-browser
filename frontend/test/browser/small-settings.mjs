import test from 'node:test'
import assert from 'node:assert/strict'
import { checkTouchTarget } from './touch-target.mjs'

export function smallSettingsTests(session) {
  test('small iPhone Settings keeps navigation, steppers and display patterns tappable', async t => {
    const { page, origin, button } = await session(t, true)
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto(origin)
    await button('Settings').tap()
    const screen = page.locator('.sv-back:not([inert]) .tube-content')
    await screen.waitFor({ timeout: 15000 })
    const tab = name => screen.getByRole('tab', { name, exact: true })
    for (const item of await screen.getByRole('tab').all()) {
      await checkTouchTarget(item)
      const glyph = item.locator('.glyph-text:visible svg')
      assert.ok((await glyph.boundingBox()).height >= 9)
    }
    for (const key of await page.locator('.detent button').all()) await checkTouchTarget(key)
    const wheel = page.locator('.rig-wheel')
    assert.ok((await wheel.boundingBox()).width >= 64)
    await checkTouchTarget(wheel)
    await checkTouchTarget(button('Display'))
    await button('Display').tap()
    const height = async selector => (await screen.locator(selector).first().boundingBox()).height
    const title = await height('.detail-title svg')
    const value = await height('.picture-option [data-emphasis=peak] svg')
    const label = await height('.option-name svg')
    const reset = await height('.picture-actions .glyph-text:visible svg')
    assert.ok(title > value && value > reset && reset > label)
    for (const key of await screen.locator('.picture-option').first().getByRole('button').all()) {
      await checkTouchTarget(key)
    }
    await button('Back').tap()
    await tab('About').tap()
    await button('Shiba II household manual').tap()
    assert.ok(await screen.locator('.manual-copy').evaluate(copy => copy.clientHeight >= 60))
    await checkTouchTarget(button('Next page'))
    await button('Next page').tap()
    await button('Back').tap()
    await tab('System').tap()
    await button('Display test').tap()
    const pattern = await screen.locator('.system-test > div > svg').boundingBox()
    const controls = await screen.locator('.system-patterns').boundingBox()
    assert.ok(pattern.height > 0 && pattern.y + pattern.height <= controls.y)
    for (const label of ['All dots', 'Odd rows', 'Even rows', 'Back']) await checkTouchTarget(button(label))
  })
}
