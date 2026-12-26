import assert from 'node:assert/strict'
import { verifyApplication } from './application-story.mjs'
import navigation from '../src/application/service/settings-navigation.json' with { type: 'json' }

await verifyApplication(async page => {
  async function openSettings() {
    await page.locator('.desktop-dock [aria-label="Settings"]').click()
    await page.locator('.sv-back:not([inert]) .rig-wheel').waitFor({ timeout: 12000 })
    await page.waitForTimeout(1800)
  }
  await openSettings()
  const screen = page.locator('.settings-study .tube-content')
  const tabs = screen.getByRole('tab')
  const tab = name => screen.getByRole('tab', { name, exact: true }).click()
  const positions = (items = tabs) => items.evaluateAll(items => items.map(item => {
    const { x, y, width, height } = item.querySelector('.glyph-text svg').getBoundingClientRect()
    return [x, y, width, height]
  }))
  const click = name => screen.getByRole('button', { name, exact: true }).click()

  const dial = page.locator('.rig-wheel')
  const box = await dial.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  for (const target of [dial, screen.getByRole('tablist')]) {
    await target.dispatchEvent('wheel', { deltaY: 100 })
    assert.equal(await dial.locator('input').inputValue(), '1')
  }
  await page.mouse.move(x + box.width / 3, y)
  await page.mouse.down()
  await page.mouse.move(x + box.width / 3, y - box.height / 3, { steps: 6 })
  await page.mouse.up()
  assert.equal(await dial.locator('input').inputValue(), '1', 'A straight swipe must not turn the dial')

  const rim = degrees => {
    const radians = degrees * Math.PI / 180
    return page.mouse.move(x + box.width * 0.42 * Math.sin(radians), y - box.height * 0.42 * Math.cos(radians))
  }
  await rim(0)
  await page.mouse.down()
  for (let degrees = 4; degrees <= 24; degrees += 4) await rim(degrees)
  await dial.locator('[data-dragging]').waitFor()
  const angle = await dial.locator('.knurl i').evaluate(node => {
    const matrix = new DOMMatrix(getComputedStyle(node).transform)
    return Math.atan2(matrix.b, matrix.a) * 180 / Math.PI
  })
  assert.ok(Math.abs(angle + 24) < 2, 'Dial should follow the pointer between stops')
  assert.equal(await dial.locator('input').inputValue(), '1')
  await page.mouse.up()
  assert.equal(await dial.locator('input').inputValue(), '2')
  await tab('Appearance')

  const anchors = () => screen.evaluate(root => {
    const result = {}
    for (const selector of ['[role=tablist]', '.tube-menu h2', '.settings-monitor > svg', 'footer']) {
      const element = root.querySelector(selector)
      if (!element) continue
      const { x, y, width, height } = element.getBoundingClientRect()
      result[selector] = [x, y, width, height]
    }
    return result
  })
  let reference
  async function check(state) {
    if (reference) {
      for (const [selector, bounds] of Object.entries(await anchors())) {
        assert.deepEqual(bounds, reference[selector], state + ' shifted ' + selector)
      }
    }
    const solid = await screen.evaluate(root => {
      const offenders = []
      for (const el of root.querySelectorAll('*')) {
        if (!el.getClientRects().length) continue
        const css = getComputedStyle(el)
        if (['Top', 'Bottom', 'Left', 'Right'].some(side =>
          css['border' + side + 'Style'] === 'solid' && parseFloat(css['border' + side + 'Width']) > 0
        )) offenders.push(el.className || el.tagName)
        if (el.matches(':is(button, a) > svg:not(.glyph-image)') && css.maskImage === 'none')
          offenders.push(el.parentElement.ariaLabel || 'navigation icon')
      }
      return offenders
    })
    assert.deepEqual(solid, [], state + ' contains solid lines or unmasked navigation icons')
    const plain = await screen.evaluate(root => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      const texts = []
      while (walker.nextNode()) {
        const node = walker.currentNode
        if (node.textContent.trim() && !node.parentElement.closest('.sr-only, svg')) texts.push(node.textContent)
      }
      return texts
    })
    assert.deepEqual(plain, [], state + ' contains text outside the matrix renderer')
  }

  async function invalidPhoto(label, role) {
    await screen.getByLabel(label).setInputFiles({ name: 'invalid.gif', mimeType: 'image/gif', buffer: Buffer.from('bad') })
    await screen.getByRole(role).getByText('JPEG').first().waitFor({ state: 'attached' })
    await check(label)
  }

  await check('Settings')
  assert.deepEqual(await tabs.evaluateAll(items => items.map(item => item.ariaLabel)),
    ['Appearance', 'Account', 'About', 'System'])
  assert.equal(await screen.locator('.schematic').count(), 0)
  for (const width of [390, 960, 1440]) {
    await page.setViewportSize({width, height: 920})
    await tab('Appearance')
    reference = await anchors()
    const initial = await positions()
    for (const item of await tabs.all()) {
      await item.hover()
      assert.equal(await item.evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)')
      await item.click()
      const label = await item.innerText()
      assert.ok(label.includes('[ ') && label.lastIndexOf(' ]') > label.indexOf('[ ') + 2)
      assert.deepEqual(await positions(), initial)
      await check(await item.getAttribute('aria-label'))
    }
  }
  await check('System')
  const toggle = name => screen.getByRole('button', { name, exact: true }).getAttribute('aria-pressed')
  for (const label of ['Startup chime', 'Dial clicks']) {
    assert.equal(await toggle(label), 'true')
    await click(label)
    assert.equal(await toggle(label), 'false')
  }
  await click('Play chime')
  await click('Stop chime')
  await click('Display test')
  for (const pattern of ['Odd rows', 'Even rows', 'All dots']) {
    await click(pattern)
    assert.equal(await toggle(pattern), 'true')
    await check(pattern)
  }
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Display test')
  await click('Display test')
  await click('Back')
  await page.reload()
  await openSettings()
  await tab('System')
  for (const label of ['Startup chime', 'Dial clicks']) {
    assert.equal(await toggle(label), 'false')
    await click(label)
  }
  await tabs.last().press('ArrowLeft')
  assert.equal(await screen.getByRole('tab', { selected: true }).getAttribute('aria-label'), 'About')
  await check('About')
  await click('Shiba II household manual')
  for (const title of navigation.tabs.find(tab => tab.id === 'about').subsections[0].contents) {
    await screen.locator('.manual-copy').getByText(title.toUpperCase(), { exact: true }).waitFor({ state: 'attached' })
    await check(title)
    await click('Next page')
  }
  await page.keyboard.press('Escape')
  await check('About menu')
  await tab('Account')
  const name = screen.getByRole('textbox', { name: 'Display name' })
  await name.fill('Kei')
  assert.ok((await name.evaluate(field => getComputedStyle(field).backgroundImage)).includes('radial-gradient'))
  assert.equal(await screen.locator('.glyph-portrait').getAttribute('viewBox'), '0 0 64 64')
  assert.ok(await name.evaluate(async field => {
    await document.fonts.ready
    return getComputedStyle(field).fontFamily.includes('Shiba Matrix') &&
      [...document.fonts].some(font => font.family.includes('Shiba Matrix') && font.status === 'loaded')
  }))
  await tab('Appearance')
  await check('Unsaved changes')
  await click('Stay')
  await click('Save changes')
  await screen.getByRole('status').waitFor()
  await check('Saved')
  await invalidPhoto('Avatar file', 'status')
  const portrait = screen.locator('.glyph-portrait')
  await screen.getByLabel('Avatar file').setInputFiles('src/application/high-water.webp')
  await portrait.locator('image').waitFor({ state: 'attached' })
  assert.equal(await portrait.getAttribute('viewBox'), '0 0 64 64')
  await click('Save changes')
  await tab('About')
  await tab('Account')
  await portrait.locator('image').waitFor({ state: 'attached' })
  await click('Remove')
  await click('Save changes')
  assert.equal(await portrait.locator('image').count(), 0)
  await click('Log out')
  await check('Signed out')
  await click('Sign in with Google')
  await tab('Appearance')
  await check('Appearance')
  const rows = screen.locator('.settings-list button')
  const before = await positions(rows)
  for (const row of await rows.all()) {
    await row.hover()
    assert.ok((await row.innerText()).startsWith('[ '))
    assert.deepEqual(await positions(rows), before)
  }
  assert.equal(await page.locator('.settings-led').count(), 0)
  for (const section of navigation.tabs.find(tab => tab.id === 'appearance').subsections) {
    await click(section.label)
    await check(section.label)
    if (section.id === 'wallpaper') {
      const gallery = screen.locator('.settings-gallery')
      const first = gallery.getByRole('button', { name: 'Pacific Highway' })
      assert.ok(await first.evaluate(node => node.clientWidth > node.parentElement.clientWidth / 3))
      await gallery.getByRole('button').last().click()
      assert.ok(await gallery.evaluate(node => node.scrollTop > 0))
      await check('Gallery scroll')
      await invalidPhoto('Wallpaper file', 'alert')
    }
    await click('Back')
  }
  await page.reload()
  async function keys(...steps) {
    for (const step of steps) await page.keyboard.press(step)
  }
  const focused = () => page.evaluate(() => document.activeElement.ariaLabel)
  const dock = page.locator('.desktop-dock')
  await dock.waitFor()
  await dock.getByRole('button', { name: 'Lounge' }).focus()
  await page.locator('.desk-window[data-app=Lounge]').waitFor()
  await keys('ArrowDown', 'ArrowDown', 'Enter')
  const wheel = page.locator('.sv-back:not([inert]) .rig-wheel')
  await wheel.waitFor({timeout: 12000})
  await keys('ArrowDown')
  assert.equal(await focused(), 'Wallpaper')
  await keys('Enter', 'ArrowLeft', 'Enter', 'Escape', 'ArrowDown', 'Enter')
  assert.equal(await focused(), 'brightness: 100%')
  await keys('Enter', 'ArrowDown', 'ArrowRight')
  assert.equal(await focused(), 'saturation: 125%')
  await keys('Escape', 'ArrowDown', 'ArrowDown', 'Enter', 'Enter', 'ArrowDown', 'Enter')
  assert.equal(await focused(), 'position: Left')
  await keys('Escape', 'ArrowDown', 'Enter', 'Enter', 'ArrowDown', 'Enter', 'ArrowDown', 'Enter')
  assert.equal(await focused(), 'title bar style: Slim')
  await keys('Escape', 'ArrowDown', 'Enter', 'Enter', 'ArrowDown', 'Enter', 'ArrowDown', 'Enter')
  assert.equal(await focused(), 'visible indicators: Signal')
  await keys('Escape', 'Escape')
  await page.locator('.sv-shutter:not([inert])').waitFor({timeout: 12000})
  const desktop = page.locator('.sv-front')
  assert.equal(await desktop.getAttribute('data-position'), 'Left')
  assert.equal(await desktop.getAttribute('data-size'), 'Large')
  assert.equal(await desktop.getAttribute('data-shadows'), 'On')
  assert.equal(await desktop.getAttribute('data-title'), 'Slim')
  const paper = page.locator('.sv-paper')
  assert.ok((await paper.evaluate(el => el.style.backgroundImage)).includes('last-chair'))
  assert.equal(await paper.evaluate(el => el.style.filter), 'brightness(125%) saturate(125%)')
  assert.ok((await dock.boundingBox()).height > (await dock.boundingBox()).width)
  assert.equal(await page.locator('.action-bank [aria-label=Notifications]').count(), 0)
  assert.equal(await page.locator('.digital-display [aria-label=Sunny]').count(), 0)
  const time = await page.locator('.digital-display time').first().innerText()
  assert.ok(time.includes('AM') || time.includes('PM'))
  await dock.getByRole('button', { name: 'Settings' }).click()
  await wheel.waitFor({timeout: 12000})
  await wheel.click()
  assert.equal(await page.getByLabel('Settings dial').inputValue(), '2', 'A tap advances the dial')
  await page.getByRole('button', { name: 'Dial 01 Appearance' }).click()
  assert.equal(await page.getByLabel('Settings dial').inputValue(), '1')
  await page.getByLabel('Settings dial').press('ArrowRight')
  assert.equal(await screen.getByRole('tab', { selected: true }).getAttribute('aria-label'), 'Account')
  await tab('System')
  assert.equal(await page.getByLabel('Settings dial').inputValue(), '4')
  const power = page.getByRole('button', { name: 'Power', exact: true })
  const ignition = page.locator('.sv-room > audio')
  await click('Startup chime')
  await power.click()
  await power.click()
  assert.ok(await ignition.evaluate(audio => audio.paused))
  await click('Startup chime')
  await power.click()
  await power.click()
  await page.waitForFunction(() => document.querySelector('.sv-room > audio').currentTime > 0)
  await power.click()
  assert.ok(await ignition.evaluate(audio => audio.paused))
  console.log('Settings matrix, navigation, dial and power checks passed')
})
