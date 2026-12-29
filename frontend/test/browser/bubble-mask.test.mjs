import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { conversation, signIn } from '../../scripts/preview.mjs'
import { testPage } from './fixture.mjs'
import { host, match, startSocialPreview, stopSocialPreview } from './social-preview.mjs'

test('fractional Lounge bubble masks keep both gradients continuous', async t => {
  const fixture = conversation(host)
  fixture.groupMessages.unshift(...conversation(match).groupMessages)
  const origin = await startSocialPreview(() => fixture)
  t.after(stopSocialPreview)
  const scale = 3
  const page = await testPage(t, { viewport: { width: 800, height: 720 }, deviceScaleFactor: scale })
  await signIn(page, origin)
  await page.goto(origin)
  await page.getByRole('button', { name: 'Lounge', exact: true }).click()
  // Keep text geometry but expose the gradient under the first letter.
  await page.addStyleTag({ content: '.aq-bubble {color:transparent!important} .aq-bubble > * {visibility:hidden}' })
  for (const own of [true, false]) {
    const bubble = page.locator(`.aq-bubble[data-own="${own}"]`)
    await bubble.waitFor()
    for (const size of [13.33, 15.5, 16.75]) {
      await bubble.evaluate((el, size) => { el.style.fontSize = size + 'px' }, size)
      const image = await bubble.screenshot()
      const { data, info: { width, height } } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      const em = size * scale
      for (let y = 0; y < height; y++) {
        // Near the rim, start past the curved corner and tail.
        const start = Math.min(y, height - 1 - y) < em * 0.33 ? 0.7 : 0.28
        const row = data.subarray(y * width * 3)
        const reference = Math.floor(width / 2) * 3
        for (let x = Math.ceil(em * start) * 3; x < em * 1.25 * 3; x++) {
          assert.ok(Math.abs(row[x] - row[reference + x % 3]) <= 5, `seam at ${size}px, own=${own}, row ${y}`)
        }
      }
    }
  }
})
