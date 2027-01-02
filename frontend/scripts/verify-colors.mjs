import { outputDirectory, signIn, conversation } from './preview.mjs'
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { ratio, pixels, coverage, background, foreground } from './contrast.mjs'
import { friend, match, roomId, startSocialPreview, stopSocialPreview } from '../test/browser/social-preview.mjs'

const dir = await outputDirectory('colors')
const checks = []
const content = 'What time does the film start?'
const fixture = conversation(match, content)
fixture.messages = [{ id: crypto.randomUUID(), userId: friend.id, author: 'Aya', content, createdAt: '2026-01-01T00:00:00Z' }]
const url = await startSocialPreview(() => fixture)
let browser
try {
  browser = await chromium.launch()
  for (const colorScheme of ['dark', 'light']) for (const [width, cinema, hasTouch = false] of [[1320, true], [1320, false], [390, false], [390, false, true]]) {
    const profile = colorScheme + '-' + width + (cinema ? '-cinema' : hasTouch ? '-touch' : '')
    const check = (rule, value, minimum) => checks.push({ profile, rule, actual: +value.toFixed(3), minimum, pass: value >= minimum })
    const page = await browser.newPage({ colorScheme, hasTouch, viewport: { width, height: 840 } })
    page.setDefaultTimeout(6000)
    await signIn(page, url)
    await Promise.all([
      page.waitForResponse(response => response.url() === url + '/api/notifications' && response.ok()),
      page.goto(cinema ? url + '/rooms/' + roomId : url),
    ])
    const click = name => page.getByRole('button', { name, exact: true }).click()
    if (!cinema) await click('Lounge')
    const pane = page.locator('.aq-chat:visible')
    await pane.locator('.aq-bubble').first().waitFor()
    await page.locator('[data-lounge-theme]').evaluate((root, scheme) => { root.dataset.loungeTheme = scheme }, colorScheme)
    const lobby = page.locator('.aq-lobby')
    await page.evaluate(() => document.fonts.ready)
    await lobby.screenshot({ path: dir + '/' + profile + '-lobby.png', animations: 'disabled' })
    if (hasTouch) {
      const mark = page.getByRole('button', { name: 'Resize Lounge from bottom right' }).locator('svg')
      check('resize grip', ratio(await foreground(mark), background(await pixels(mark))), 3)
    }
    const textContrast = async (name, locator) => {
      const target = locator.first()
      await target.waitFor()
      check(name, ratio(await foreground(target), background(await pixels(target))), 4.5)
    }
    const iconContrast = async (name, button) => {
      const face = button.locator('.aq-key')
      check(name, ratio(await foreground(face), background(await pixels(face))), 3)
    }
    await textContrast('toolbar', lobby.locator('.aq-tool'))
    await textContrast('screening action', lobby.locator('.aq-start .aq-key'))
    await textContrast('room heading', lobby.locator('[data-center=true] .aq-heading'))
    await textContrast('date', pane.locator('.aq-date'))
    await textContrast('incoming message', pane.locator('.aq-bubble'))
    if (width > 535) {
      await textContrast('selected conversation', lobby.locator('.aq-nav [aria-pressed=true] .aq-label'))
      await textContrast('direct conversation', lobby.locator('.aq-nav [aria-pressed=false] .aq-label'))
      await textContrast('member action', lobby.locator('.aq-members .aq-key'))
      await textContrast('member selection', lobby.locator('.aq-members [aria-pressed=true] .aq-label'))
      await textContrast('timestamp', pane.locator('time'))
    }
    if (!hasTouch) await pane.locator('.aq-bubble').first().hover()
    await iconContrast('reply icon', pane.getByRole('button', { name: 'Reply to Mika' }))
    await iconContrast('message options icon', pane.getByRole('button', { name: 'Message options' }))
    await click('Reply to Mika')
    await page.mouse.move(0, 0)
    const reply = pane.locator('.aq-quote')
    const field = pane.getByRole('textbox', { name: 'Message' })
    const send = pane.getByRole('button', { name: 'Send' })
    await field.focus()
    await page.evaluate(() => document.fonts.ready)
    await pane.screenshot({ path: dir + '/' + profile + '.png' })
    await iconContrast('cancel reply icon', reply.getByRole('button', { name: 'Cancel reply' }))
    const preview = await pixels(reply)
    const input = await pixels(field)
    const bareReply = await pixels(reply, '.aq-quote { background: transparent !important }')
    const bareInput = await pixels(field, '.aq-compose input { background: transparent !important }')
    check('reply area at 1.3:1', coverage(preview, bareReply, 1.3), .6)
    check('field area at 1.2:1', coverage(input, bareInput, 1.2), .6)
    check('reply excerpt', ratio(await foreground(reply.locator('span').first()), background(preview)), 4.5)
    check('focus against field', ratio(await foreground(field, 'borderTopColor'), background(input)), 3)
    const disabled = await pixels(send)
    await field.fill('At seven.')
    const enabled = await pixels(send)
    check('send state area at 1.5:1', coverage(disabled, enabled, 1.5), .6)
    check('send label', ratio(await foreground(send.locator('.aq-key')), background(enabled)), 3)
    check('draft text', ratio(await foreground(field), background(input)), 4.5)
    await pane.locator('.aq-compose').screenshot({ path: dir + '/' + profile + '-draft.png' })
    await field.fill('@Mi')
    const mentions = pane.getByRole('listbox', { name: 'Mention a member' })
    const selected = mentions.getByRole('option', { name: 'Mika', selected: true })
    await textContrast('selected mention', selected.locator('.aq-label'))
    await mentions.screenshot({ path: dir + '/' + profile + '-mentions.png' })
    await field.press('Escape')
    if (!cinema && !hasTouch) {
      await click('Friends')
      const dialog = page.getByRole('dialog')
      const search = dialog.getByRole('textbox')
      await search.focus()
      const surface = dialog.locator('.aq-sheet-body')
      const base = background(await pixels(surface))
      check('friends ID', ratio(await foreground(surface.getByText('Your ID', { exact: true })), base), 4.5)
      check('search focus', ratio(await foreground(search, 'borderTopColor'), background(await pixels(search))), 3)
      await dialog.screenshot({ path: dir + '/' + profile + '-friends.png' })
      await click('Done')
      await dialog.waitFor({ state: 'hidden' })
      await click('Rooms')
      await click('Film club · Settings')
      const danger = dialog.getByRole('button', { name: 'Delete room' })
      await danger.waitFor()
      await page.mouse.move(0, 0)
      for (const [name, selector] of [['heading', 'h3'], ['field label', '[data-slot="field-label"]'], ['action', '[data-tone=danger] .aq-key']]) {
        const item = surface.locator(selector).first()
        check('settings ' + name, ratio(await foreground(item), background(await pixels(item))), 4.5)
      }
      await dialog.screenshot({ path: dir + '/' + profile + '-settings.png' })
      await danger.hover()
      check('delete hover', ratio(await foreground(danger.locator('.aq-key')), background(await pixels(danger.locator('.aq-key')))), 4.5)
      await dialog.screenshot({ path: dir + '/' + profile + '-hover.png' })
    }
    await page.close()
  }
} finally {
  if (browser) await browser.close()
  await stopSocialPreview()
}
const failures = checks.filter(check => !check.pass)
await writeFile(dir + '/report.json', JSON.stringify(checks, null, 2))
console.log(JSON.stringify({ dir, checks: checks.length, failures }))
if (failures.length) process.exitCode = 1
