import test from 'node:test'
import assert from 'node:assert/strict'

function keyboardHeight(input, value) {
  return input.evaluate(async (_, value) => {
    if (value) Object.defineProperty(visualViewport, 'height', { configurable: true, value })
    else delete visualViewport.height
    visualViewport.dispatchEvent(new Event('resize'))
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }, value)
}

async function openKeyboard(input, height) {
  await keyboardHeight(input, height)
  const visible = await input.evaluate(field => {
    const row = field.closest('.aq-compose').getBoundingClientRect()
    const panel = field.closest('.aq-content').getBoundingClientRect()
    const box = field.getBoundingClientRect()
    return document.activeElement === field && row.top >= panel.top &&
      row.bottom <= Math.min(panel.bottom, visualViewport.height) + 1 &&
      [box.top + 2, box.bottom - 2].every(y => document.elementFromPoint(box.x + box.width / 2, y) === field)
  })
  assert.ok(visible, 'Chat input clipped with ' + height + 'px available')
}

export async function checkChatKeyboard(input, height) {
  await input.tap()
  const before = await input.boundingBox()
  await openKeyboard(input, height)
  await keyboardHeight(input, 0)
  assert.deepEqual(await input.boundingBox(), before)
  await input.blur()
}

export function chatKeyboardTests(session) {
  for (const engine of ['WebKit', 'Chromium']) {
    test(engine + ' restores a positioned Lounge after repeated keyboard dismissals', async t => {
      const { page, open, input, button } = await session(t, engine === 'WebKit', '/', { hasTouch: true, isMobile: true })
      await page.setViewportSize({ width: 402, height: 874 })
      await open()
      const frame = page.locator('.aqua-window')
      const grip = button('Resize Lounge from bottom right')
      await frame.locator('.window-move').press('Shift+ArrowDown')
      await grip.press('Shift+ArrowLeft')
      await grip.press('Shift+ArrowUp')
      const placed = await frame.boundingBox()
      assert.ok(placed.height > 415)
      for (const blurFirst of [false, true]) {
        await input.tap()
        await openKeyboard(input, 415)
        assert.ok((await frame.boundingBox()).height <= 415)
        if (blurFirst) await input.blur()
        await keyboardHeight(input, 535)
        await keyboardHeight(input, 0)
        assert.deepEqual(await frame.boundingBox(), placed)
        if (!blurFirst) await input.blur()
      }
      await grip.press('Shift+ArrowUp')
      const resized = await frame.boundingBox()
      assert.equal(resized.height, placed.height - 16)
      await checkChatKeyboard(input, 390)
      assert.deepEqual(await frame.boundingBox(), resized)
      await input.tap()
      await openKeyboard(input, 415)
      await page.setViewportSize({ width: 320, height: 568 })
      await keyboardHeight(input, 0)
      const narrow = await frame.boundingBox()
      const stage = await page.locator('.preview-stage').boundingBox()
      assert.ok(narrow.x + narrow.width <= stage.x + stage.width + 1)
      assert.ok(narrow.y + narrow.height <= stage.y + stage.height + 1)
      await checkChatKeyboard(input, 240)
      assert.deepEqual(await frame.boundingBox(), narrow)
    })
  }

  test('landscape chat keeps the message row above the keyboard and restores it on dismissal', async t => {
    const { page, open, input } = await session(t, true)
    await open()
    for (const [width, height, visible] of [[568, 320, 156], [852, 393, 183]]) {
      await page.setViewportSize({ width, height })
      await checkChatKeyboard(input, visible)
    }
  })

  for (const standalone of [false, true]) {
    test(`iPhone chat fits above the keyboard in ${standalone ? 'the PWA' : 'Safari'}`, async t => {
      const { page, open, input } = await session(t, true)
      if (standalone) await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
      await open()
      assert.ok(await input.evaluate(field => parseFloat(getComputedStyle(field).fontSize) >= 16))
      const dock = page.locator('.desktop-dock')
      const front = page.locator('.sv-front')
      const room = page.locator('.hibari-console')
      await input.tap()
      for (const [height, offsetTop] of [[376, 0], [376, 95]]) {
        await page.evaluate(({ height, offsetTop }) => {
          const viewport = window.visualViewport
          Object.defineProperties(viewport, { height: { value: height, configurable: true }, offsetTop: { value: offsetTop, configurable: true } })
          viewport.dispatchEvent(new Event(offsetTop ? 'scroll' : 'resize'))
        }, { height, offsetTop })
        await dock.waitFor({ state: 'hidden' })
        assert.equal(await front.evaluate(el => getComputedStyle(el).overflowY), 'clip')
        const frame = await room.boundingBox()
        assert.equal(frame.y, offsetTop)
        assert.equal(frame.height, height)
        const box = await input.boundingBox()
        const gap = offsetTop + height - box.y - box.height
        assert.ok(gap >= 0 && gap < 48, 'keyboard gap ' + gap)
        assert.equal(await page.evaluate(() => {
          window.scrollTo(0, innerHeight)
          return scrollY
        }), 0)
      }
      await page.evaluate(() => {
        delete visualViewport.height
        delete visualViewport.offsetTop
        visualViewport.dispatchEvent(new Event('resize'))
      })
      await dock.waitFor()
      assert.equal((await room.boundingBox()).y, 0)
    })
  }
}
