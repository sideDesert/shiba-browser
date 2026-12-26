import assert from 'node:assert/strict'
export { prepare } from './history.mjs'

export async function explore({ page, step, touch, button }) {
  const field = page.getByRole('textbox', { name: 'Message', exact: true })
  const log = page.getByRole('log', { name: 'Messages', exact: true })
  const press = target => target[touch ? 'tap' : 'click']()
  const root = page.locator('.aqua-window')
  const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  const pinned = []
  const snapshot = async label => {
    const state = await log.evaluate(list => {
      const rect = list.getBoundingClientRect()
      const rows = [...list.querySelectorAll('[data-message-id]')]
      const index = rows.findIndex(row => row.getBoundingClientRect().bottom > rect.top + 1)
      return { index, bottom: Math.round(list.scrollHeight - list.clientHeight - list.scrollTop), height: list.clientHeight,
        width: list.clientWidth, rows: rows.length }
    })
    console.log('geometry', label, JSON.stringify(state))
    if (!['mid', 'narrow', 'reading'].includes(label) && Math.abs(state.bottom) > 2) pinned.push(label)
    assert.equal(state.rows, 100)
    assert.ok(state.height > 0 && state.width > 0)
    return state
  }
  let text = ''
  async function focusEnd() {
    await press(field)
    await field.evaluate(el => {
      if (document.activeElement !== el) throw Error('Message lost focus')
      el.setSelectionRange(el.value.length, el.value.length)
    })
  }
  async function type(word) {
    text += word
    await page.keyboard.type(word)
    assert.equal(await field.inputValue(), text)
  }
  await step('resize-open', async () => {
    await press(button('Lounge'))
    await log.locator('[data-message-id]').nth(99).waitFor()
    await focusEnd()
    await type('Film')
  })
  await snapshot('initial')
  const viewport = page.viewportSize()
  if (touch) {
    const keyboard = height => page.evaluate(height => {
      if (height) Object.defineProperty(visualViewport, 'height', { value: height, configurable: true })
      else delete visualViewport.height
      visualViewport.dispatchEvent(new Event('resize'))
    }, height)
    await step('resize-keyboard-type', async () => {
      await keyboard(385)
      await type(' night')
      await page.locator('.hibari-console[data-occluded]').waitFor()
      assert.ok(await field.evaluate(el => document.activeElement === el && el.getBoundingClientRect().bottom <= 386))
    })
    await snapshot('keyboard')
    await step('resize-keyboard-close', async () => {
      await keyboard(0)
      await page.locator('.hibari-console:not([data-occluded])').waitFor()
    })
    await step('resize-rotate-type', async () => {
      await page.setViewportSize({ width: viewport.height, height: viewport.width })
      await type(' at')
      await frames()
    })
    await snapshot('landscape')
    await step('resize-rotate-back', async () => {
      await page.setViewportSize(viewport)
      await frames()
      await focusEnd()
    })
  } else {
    const title = page.locator('[aria-label="Lounge window title bar"]')
    const zoom = page.locator('.aqua-window[data-zoom=true]:not([data-zooming])')
    await step('resize-maximize-type', async () => {
      await title.dblclick()
      await focusEnd()
      await type(' night')
      await zoom.waitFor()
    })
    await snapshot('max')
    await step('resize-restore', async () => {
      await title.dblclick()
      await page.locator('.aqua-window[data-zoom=false]:not([data-zooming])').waitFor()
    })
    const handle = button('Resize Lounge from bottom right')
    const drag = async (x, y) => {
      const box = await handle.boundingBox()
      const left = box.x + box.width / 2
      const top = box.y + box.height / 2
      await page.mouse.move(left, top)
      await page.mouse.down()
      try {
        await page.mouse.move(left + x, top + y, { steps: 10 })
      } finally { await page.mouse.up() }
    }
    const initial = await root.boundingBox()
    await step('resize-drag-smaller', async () => {
      await drag(-420, -220)
      assert.ok((await root.boundingBox()).width < initial.width - 100)
      await focusEnd()
      await type(' at')
    })
    await snapshot('small')
    await step('resize-drag-larger', async () => {
      await drag(420, 220)
      await frames()
      assert.ok((await root.boundingBox()).width >= initial.width - 5)
    })
  }
  await snapshot('restored')
  if (!touch) {
    await page.locator('[aria-label="Lounge window title bar"]').dblclick()
    await page.locator('.aqua-window[data-zoom=true]:not([data-zooming])').waitFor()
  }
  await focusEnd()
  await step('resize-repeated-input', async () => {
    for (let i = 0; i < 3; i++) {
      await page.setViewportSize(touch ? { width: viewport.height, height: viewport.width } : { width: 730, height: 520 })
      await type(' ' + i)
      await page.setViewportSize(viewport)
      await type('!')
    }
    await frames()
    await focusEnd()
    await type(' done')
  })
  await snapshot('repeated')
  await log.evaluate(el => { el.scrollTop = (el.scrollHeight - el.clientHeight) / 2 })
  await frames()
  const anchor = await snapshot('mid')
  let narrow
  await step('resize-reading', async () => {
    await page.setViewportSize(touch ? { width: viewport.height, height: viewport.width } : { width: 730, height: 520 })
    await frames()
    narrow = await snapshot('narrow')
    await page.setViewportSize(viewport)
    await frames()
  })
  const restored = await snapshot('reading')
  assert.notEqual(narrow.width, anchor.width)
  console.log('anchor drift in rows', narrow.index - anchor.index, restored.index - anchor.index)
  assert.equal(await field.inputValue(), text)
  assert.deepEqual(pinned, [], 'Lost the bottom during ' + pinned.join(', '))
  assert.equal(narrow.index, anchor.index)
  assert.equal(restored.index, anchor.index)
  assert.equal(await button('Latest messages').count(), 0)
}
