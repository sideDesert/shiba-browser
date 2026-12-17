import assert from 'node:assert/strict'

export async function checkToolbarHeights(toolbar) {
  const mismatches = await toolbar.locator('.shiba-search, .shiba-segments[data-slot], .shiba-button')
    .evaluateAll(controls => controls.filter(control => control.getClientRects().length > 0).flatMap(control => {
      const height = parseFloat(getComputedStyle(control).height)
      const expected = control.closest('.shiba-search') && control.tagName === 'BUTTON'
        ? control.getBoundingClientRect().width
        : parseFloat(getComputedStyle(control).getPropertyValue('--toolbar-control-height'))
      return height === expected ? [] : [{ control: control.textContent || control.className, height, expected }]
    }))
  assert.deepEqual(mismatches, [])
}

export async function checkPreviewLayout(t, browser, devOrigin, width) {
  const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: width === 390 })
  t.after(() => page.close())
  page.setDefaultTimeout(7000)
  for (const component of ['rooms', 'chat', 'cinema', 'people', 'window', 'desktop']) {
    await page.goto(devOrigin + '/playground?component=' + component)
    const frame = page.locator('.desk-window:visible').first()
    await frame.locator('.desk-window-header:visible').first().waitFor()
    if (component !== 'desktop') {
      const content = frame.locator('.desk-window-content:visible').first()
      assert.equal(await content.evaluate(node => getComputedStyle(node).overflowY), 'auto', component)
      assert.equal(await content.locator('.desk-window-header').count(), 0, component)
    }
    if (process.env.SHIBA_LAYOUT_SCREENSHOTS) {
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: process.env.SHIBA_LAYOUT_SCREENSHOTS + '/' + width + '-preview-' + component + '.png', animations: 'disabled' })
    }
  }
}

export async function checkAppLayout(t, browser, origin, width) {
  const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: width === 390 })
  t.after(() => page.close())
  page.setDefaultTimeout(7000)
  await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
  await page.goto(origin)
  const shortcuts = page.getByRole('navigation', { name: 'Desktop shortcuts' })
  for (const app of ['Rooms', 'Chat', 'Cinema', 'Friends', 'Settings']) {
    await shortcuts.getByRole('button', { name: 'Open ' + app, exact: true }).press('Enter')
    const frame = page.getByRole('region', { name: app + ' window', exact: true })
    await frame.locator('.desk-window-header:visible').first().waitFor()
    if (['Rooms', 'Chat', 'Cinema'].includes(app)) await frame.getByText('Film club', { exact: true }).first().waitFor()
    if (app === 'Friends') await frame.getByText('Aya', { exact: true }).first().waitFor()
    const dimensions = await frame.evaluate(root => {
      const header = root.querySelector('.desk-window-header')
      const content = header.nextElementSibling
      return [
        getComputedStyle(header).paddingInlineStart,
        getComputedStyle(header).paddingBlockStart,
        getComputedStyle(content).paddingInlineStart,
        getComputedStyle(content).overflowY,
        root.scrollWidth - root.clientWidth,
        content.scrollWidth - content.clientWidth,
      ]
    })
    assert.deepEqual(dimensions, ['12px', '8px', app === 'Chat' ? '0px' : '12px', 'auto', 0, 0], app)
    if (process.env.SHIBA_LAYOUT_SCREENSHOTS) {
      await page.mouse.move(0, 0)
      await page.screenshot({ path: process.env.SHIBA_LAYOUT_SCREENSHOTS + '/' + width + '-' + app + '.png', animations: 'disabled' })
    }
  }
}

export async function checkRoomsReopen(page, frame, rooms) {
  await frame.getByRole('button', { name: 'Close Rooms' }).click()
  await frame.waitFor({ state: 'detached' })
  const gate = Promise.withResolvers()
  const url = '**/api/rooms?action=rooms'
  await page.route(url, async route => {
    await gate.promise
    await route.fulfill({ json: rooms.slice(0, 5) })
  }, { times: 1 })
  try {
    await Promise.all([
      page.waitForRequest(url, { timeout: 5000 }),
      page.getByRole('button', { name: 'Open Rooms', exact: true }).click(),
    ])
    await frame.getByRole('button', { name: 'Open Room 3', exact: true }).waitFor({ timeout: 2000 })
    assert.equal(await frame.locator('.shiba-skeleton-art').count(), 0)
  } finally {
    gate.resolve()
  }
  await frame.getByRole('button', { name: 'Open Room 4', exact: true }).waitFor()
}

export async function checkSendAlignment(send) {
  const gaps = await send.evaluate(button => {
    const field = button.parentElement.getBoundingClientRect()
    const rect = button.getBoundingClientRect()
    return [rect.top - field.top, field.right - rect.right, field.bottom - rect.bottom]
  })
  assert.equal(gaps[0], gaps[2], 'Send is vertically centered')
  assert.equal(gaps[1], gaps[2], 'Send has equal end and bottom insets')
}

export async function checkRadius(control) {
  const { parentRadius, border, padding, childRadius } = await control.evaluate(element => {
    const parent = getComputedStyle(element.parentElement)
    return {
      parentRadius: parseFloat(parent.borderBottomRightRadius),
      border: parseFloat(parent.borderBottomWidth),
      padding: parseFloat(parent.paddingBottom),
      childRadius: parseFloat(getComputedStyle(element).borderBottomRightRadius),
    }
  })
  assert.equal(childRadius, Math.max(0, parentRadius - border - padding))
}

export function checkBox(actual, expected) {
  for (const key of ['x', 'y', 'width', 'height']) {
    assert.ok(Math.abs(actual[key] - expected[key]) <= 1, key + ': expected ' + expected[key] + ', got ' + actual[key])
  }
}
