import sharp from 'sharp'
import assert from 'node:assert/strict'
import test from 'node:test'
import { requestId, friend, roomId } from './social-preview.mjs'

export function photoTests(session) {
  test('chat images use authenticated WebP storage without a public photo URL', async t => {
    const { page, open, button, input, fixture, origin } = await session(t)
    await open()
    await input.fill('Look')
    const png = await sharp('public/assets/wallpapers/harbor-light.webp').resize(800).png().toBuffer()
    await page.locator('.aq-compose input[type=file]').setInputFiles({
      name: 'picture.png', mimeType: 'image/png', buffer: png,
    })
    const preview = page.getByAltText('Photo preview')
    await preview.evaluate(image => image.decode())
    await button('Remove photo').click()
    assert.equal(await input.inputValue(), 'Look')
    await page.locator('.aq-compose input[type=file]').setInputFiles({ name: 'picture.png', mimeType: 'image/png', buffer: png })
    await preview.evaluate(image => image.decode())
    assert.equal(fixture.attachment, undefined)
    assert.equal(await input.inputValue(), 'Look')
    await button('Send').click()
    const link = page.getByRole('link', { name: 'Open photo' })
    await link.locator('img').evaluate(image => image.decode())
    await link.click()
    await page.getByAltText('Full size photo').evaluate(image => image.decode())
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    assert.equal(fixture.attachment.target, roomId)
    assert.equal(fixture.attachment.kind, 'group')
    assert.equal((await sharp(fixture.attachment.bytes).metadata()).format, 'webp')
    const path = await link.getAttribute('href')
    assert.equal(path, '/api/attachments?id=' + requestId)
    const image = await page.request.get(origin + path)
    assert.equal(image.status(), 200)
    assert.equal(image.headers()['cache-control'], 'private, no-store')
    assert.deepEqual(await image.body(), fixture.attachment.bytes)
    await page.context().clearCookies()
    assert.equal((await page.request.get(origin + path)).status(), 401)
  })

  for (const mobile of [true, false]) test('chat images send without captions in ' + (mobile ? 'mobile rooms' : 'direct chat'), async t => {
    const { page, open, button, input, fixture } = await session(t, mobile)
    await open()
    if (!mobile) await button('Aya').click()
    const bytes = await sharp('public/assets/wallpapers/harbor-light.webp').resize(400).png().toBuffer()
    await input.evaluate((el, data) => {
      const clipboardData = new DataTransfer()
      clipboardData.items.add(new File([new Uint8Array(data)], 'pasted.png', { type: 'image/png' }))
      el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }))
    }, [...bytes])
    await page.getByAltText('Photo preview').waitFor()
    assert.equal(await input.inputValue(), '')
    await button('Send').click()
    await page.getByAltText('Shared photo').evaluate(image => image.decode())
    assert.equal(fixture.attachment.kind, mobile ? 'group' : 'direct')
    if (!mobile) assert.equal(fixture.attachment.target, friend.id)
    assert.equal(await page.getByText('[image:').count(), 0)
  })
}
