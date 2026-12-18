import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { friend, match, roomId, reset, startSocialPreview, stopSocialPreview } from '../test/browser/social-preview.mjs'

const linear = Array.from({ length: 256 }, (_, i) => {
  const v = i / 255
  return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
})
function luminance(rgb, i = 0) {
  return .2126 * linear[rgb[i]] + .7152 * linear[rgb[i + 1]] + .0722 * linear[rgb[i + 2]]
}
function ratio(a, b) {
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
}
async function pixels(locator, style = '') {
  const png = await locator.screenshot({ style, animations: 'disabled', caret: 'hide' })
  return sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
}
function coverage(a, b, minimum) {
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) throw Error('State changed dimensions')
  let count = 0
  for (let i = 0; i < a.data.length; i += 3) {
    if (ratio(luminance(a.data, i), luminance(b.data, i)) >= minimum) count++
  }
  return count / (a.info.width * a.info.height)
}
function background(image) {
  const counts = new Map()
  for (let i = 0; i < image.data.length; i += 3) {
    const rgb = image.data.readUIntBE(i, 3)
    counts.set(rgb, (counts.get(rgb) ?? 0) + 1)
  }
  const [rgb] = [...counts].sort((a, b) => b[1] - a[1])[0]
  return luminance([rgb >> 16, rgb >> 8 & 255, rgb & 255])
}
async function foreground(locator, property = 'color') {
  return luminance(await locator.evaluate((node, prop) => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.fillStyle = getComputedStyle(node)[prop]
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data]
  }, property))
}

async function checkMobileSelection(page, profile, hasTouch, check) {
  const colors = locator => locator.evaluate(node => {
    const style = getComputedStyle(node)
    const icon = node.querySelector('svg')
    return { fill: style.backgroundColor, ink: style.color, icon: icon && getComputedStyle(icon).color }
  })
  const bar = page.locator('.desk-main > nav')
  const expected = await page.locator('.shiba-desktop[data-mobile]').evaluate(root => {
    const probe = document.createElement('span')
    probe.style.cssText = 'background-color: var(--workbench); color: var(--text)'
    root.append(probe)
    const { backgroundColor, color } = getComputedStyle(probe)
    probe.remove()
    return { fill: backgroundColor, ink: color, icon: color }
  })
  for (const app of ['Friends', 'Settings', 'Chat']) {
    const tile = page.getByRole('button', { name: 'Open ' + app, exact: true })
    if (hasTouch) await tile.tap()
    else {
      await tile.click()
      await page.mouse.move(0, 0)
    }
    const rail = page.locator(app === 'Chat' ? '.shiba-segments[data-variant=filters]:visible' : '[data-slot=tabs-list]:visible')
    const selected = rail.locator(':scope > :is([data-selected], [data-checked])')
    await selected.waitFor()
    for (const state of hasTouch ? ['rest'] : ['rest', 'hover', 'focus-visible']) {
      const measure = async locator => {
        if (state === 'hover') await locator.hover()
        if (state === 'focus-visible') {
          await page.mouse.move(0, 0)
          await page.keyboard.press('Tab')
          await locator.focus()
          await locator.evaluate(node => {
            if (!node.matches(':focus-visible')) throw Error('Missing keyboard focus')
          })
        }
        return colors(locator)
      }
      for (const [surface, locator] of [['bottom', tile], ['top', selected]]) {
        const actual = await measure(locator)
        if (surface === 'bottom') {
          const fill = background(await pixels(tile))
          check(app + ' bottom fill against bar ' + state, ratio(fill, background(await pixels(bar))), 1.15)
          check(app + ' bottom contrast ' + state, ratio(await foreground(tile), fill), 4.5)
        }
        for (const key of surface === 'top' ? ['fill', 'ink', 'icon'] : ['ink', 'icon']) {
          if (key === 'icon' && !actual.icon && surface === 'top' && app === 'Chat') continue
          checks.push({ profile, rule: app + ' ' + surface + ' selected ' + state + ' ' + key,
            actual: actual[key], expected: expected[key], pass: actual[key] === expected[key] })
        }
      }
      check(app + ' selected contrast ' + state, ratio(await foreground(selected), background(await pixels(selected))), 4.5)
      await rail.screenshot({ path: dir + '/' + profile + '-' + app + '-' + state + '.png' })
    }
  }
}

await mkdir('../tmp', { recursive: true })
const dir = await mkdtemp(resolve('../tmp/colors-'))
const checks = []
const fixture = { ...reset(), accepted: true, messages: [{
  id: crypto.randomUUID(), userId: friend.id, author: 'Aya', content: 'What time does the film start?', createdAt: '2026-01-01T00:00:00Z',
}] }
fixture.groupMessages = [{
  id: crypto.randomUUID(), user_id: match.id, user: match,
  content: 'What time does the film start?', created_at: '2026-01-01T00:00:00Z',
}]
const url = await startSocialPreview(() => fixture)
let browser
try {
  browser = await chromium.launch()
  for (const colorScheme of ['dark', 'light']) for (const [width, cinema, hasTouch = false] of [[1320, true], [1320, false], [390, false], [390, false, true]]) {
    const profile = colorScheme + '-' + width + (cinema ? '-cinema' : hasTouch ? '-touch' : '')
    const check = (rule, value, minimum) => checks.push({ profile, rule, actual: +value.toFixed(3), minimum, pass: value >= minimum })
    const page = await browser.newPage({ colorScheme, hasTouch, viewport: { width, height: 840 } })
    page.setDefaultTimeout(6000)
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url, httpOnly: true }])
    await page.goto(cinema ? url + '/rooms/' + roomId : url)
    const click = name => page.getByRole('button', { name, exact: true }).click()
    if (width === 390) await checkMobileSelection(page, profile, hasTouch, check)
    else await click(cinema ? 'Show chat' : 'Open Chat')
    if (width === 390) {
      const nav = page.locator('.desk-main > nav')
      const tile = nav.locator('button[aria-current]')
      const active = tile.locator(':scope > span:last-child')
      if (!hasTouch) await page.mouse.move(0, 0)
      const inactive = nav.locator('button:not([aria-current]) > span:last-child').first()
      const bg = background(await pixels(nav))
      check('selected label', ratio(await foreground(active), background(await pixels(tile))), 4.5)
      check('inactive label', ratio(await foreground(inactive), bg), 4.5)
      check('label state separation', ratio(await foreground(active), await foreground(inactive)), 1.3)
      await nav.screenshot({ path: dir + '/' + profile + '-nav.png' })
      if (!hasTouch) {
        for (const state of ['hover', 'focus-visible']) {
          if (state === 'hover') await tile.hover()
          else {
            await page.mouse.move(0, 0)
            await tile.focus()
            await page.keyboard.press('Shift+Tab')
            await page.keyboard.press('Tab')
          }
          await nav.locator('button[aria-current]:' + state).waitFor()
          check('selected label ' + state, ratio(await foreground(active), background(await pixels(tile))), 4.5)
          await nav.screenshot({ path: dir + '/' + profile + '-nav-' + state + '.png' })
        }
      }
    }
    if (!cinema) await click('Aya')
    if (hasTouch) {
      await page.locator('.shiba-message-body').first().click({ button: 'right' })
      await page.getByRole('menuitem', { name: 'Reply' }).click()
    } else await click(cinema ? 'Reply to Mika' : 'Reply to Aya')
    await page.mouse.move(0, 0)
    const pane = page.locator('.room-chat-pane:visible')
    const reply = pane.locator('.reply-preview')
    const field = pane.locator('.shiba-input-action')
    const draft = field.locator('textarea')
    const send = field.locator('.room-chat-send')
    await draft.focus()
    await page.evaluate(() => document.fonts.ready)
    await pane.screenshot({ path: dir + '/' + profile + '.png' })
    // Compare each painted surface with its own backdrop, keeping glyphs and layout fixed.
    const preview = await pixels(reply)
    const input = await pixels(field)
    const bareReply = await pixels(reply, '.reply-preview, .reply-preview::before { background: transparent !important }')
    const bareInput = await pixels(field, '.room-chat-footer .shiba-input-action { background: transparent !important }')
    check('reply area at 1.3:1', coverage(preview, bareReply, 1.3), .6)
    check('field area at 1.2:1', coverage(input, bareInput, 1.2), .6)
    check('reply excerpt', ratio(await foreground(reply.locator('span').first()), background(preview)), 4.5)
    check('reply author', ratio(await foreground(reply.locator('strong')), background(preview)), 4.5)
    check('focus against field', ratio(await foreground(field, 'borderTopColor'), background(input)), 3)
    const disabled = await pixels(send)
    await draft.fill('At seven.')
    const enabled = await pixels(send)
    const box = await field.boundingBox()
    const text = await draft.boundingBox()
    const dimensions = [
      ['draft top inset', text.y - box.y, 4],
      ['draft bottom inset', box.y + box.height - text.y - text.height, 4],
      ['draft height matches send', text.height, (await send.boundingBox()).height],
    ]
    for (const [rule, actual, expected] of dimensions) {
      checks.push({ profile, rule, actual, expected, pass: Math.abs(actual - expected) <= 0.25 })
    }
    check('send state area at 1.5:1', coverage(disabled, enabled, 1.5), .6)
    check('send icon', ratio(await foreground(send), background(enabled)), 3)
    check('draft text', ratio(await foreground(draft), background(input)), 4.5)
    await pane.locator('.room-chat-footer').screenshot({ path: dir + '/' + profile + '-draft.png' })
    await page.close()
  }
} finally {
  await browser?.close()
  await stopSocialPreview()
}
const failures = checks.filter(check => !check.pass)
await writeFile(dir + '/report.json', JSON.stringify(checks, null, 2))
console.log(JSON.stringify({ dir, checks: checks.length, failures }))
if (failures.length) process.exitCode = 1
