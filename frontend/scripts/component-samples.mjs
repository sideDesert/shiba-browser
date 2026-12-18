import { build } from 'vite'
import { readdirSync } from 'node:fs'
import { scanFrame } from './component-audit.mjs'

async function bundle() {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      lib: { entry: 'test/component-samples.tsx', formats: ['iife'], name: 'ShibaAuditSamples' },
    },
  })
  const files = [result].flat().flatMap((r) => r.output)
  return {
    js: files.find((f) => f.type === 'chunk').code,
    css: files.find((f) => f.fileName.endsWith('.css')).source,
  }
}
let built
const states = {
  account: {
    'brand-mark': 'img[src$="shiba-mark.webp"]',
    clock: 'time:not(:empty)',
    'count-badge': '.shiba-count-badge',
    checkbox: '[role=checkbox]',
    feedback: 'p[role=status]',
    'photo-input': 'input[type=file]',
    'reference-id': 'div:has(> .shiba-copy-reference)',
    'ticket-button': '.ticket-button',
  },
  directory: {
    'invite-code-field': 'input[readonly]',
    'invite-qr': 'figure:has(svg)',
    'person-rows-skeleton': '.shiba-skeleton-art > div',
    skeleton: '.shiba-skeleton-block',
    pagination: '.shiba-pagination',
    'split-pane': '.shiba-splitter',
  },
  upload: { 'photo-input': '.shiba-photo-overlay:focus-within' },
  choices: { tabs: '[role=tablist]', select: 'select:focus' },
  command: { 'command-palette': '[data-slot=command-input]' },
  menu: { menu: '[data-slot=menu-item]' },
  popover: { popover: '.shiba-info-popover' },
  tooltip: { 'icon-tooltip-button': 'button[aria-label="More information"]', tooltip: '.shiba-tooltip' },
  standalone: { input: '[data-shiba-field]:focus' },
  search: { 'search-field': '.shiba-search:focus-within' },
  composer: { input: '.shiba-input-action:focus-within' },
  toast: { toast: '.shiba-toast' },
}
export async function samples(page, profile, dir, index, frames, errors) {
  const { js, css } = await (built ??= bundle())
  const url = new URL('/__component_samples', page.url()).href
  const base = readdirSync('dist/client/assets').find((f) => f.startsWith('index-') && f.endsWith('.css'))
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/${base}"><body style="background:var(--workbench);color:var(--text)"><main style="display:grid;grid-template-columns:minmax(0,1fr);gap:16px;width:min(100%,390px);padding:24px;margin:auto"></main></body>`,
    }),
  )
  await page.goto(url)
  await page.addStyleTag({ content: css })
  await page.addScriptTag({ content: js })
  for (const [state, targets] of Object.entries(states)) {
    try {
      await page.mouse.move(0, 0)
      await page.evaluate((s) => window.renderAuditSample(s), state)
      const trigger = { command: 'Find commands', menu: 'File', popover: 'Show details', toast: 'Notify' }[state]
      if (trigger)
        await page
          .getByText(trigger, { exact: true })
          .or(page.getByLabel(trigger, { exact: true }))
          .first()
          .click()
      if (state === 'tooltip') {
        await page.locator(targets['icon-tooltip-button']).waitFor()
        await page.keyboard.press('Tab')
        await page.locator(targets['icon-tooltip-button']).focus()
        if (!(await page.locator(targets.tooltip).isVisible()))
          await page.locator(targets['icon-tooltip-button']).hover()
      }
      if (state === 'account' || state === 'upload') await page.locator('input[type=file]').focus()
      const field = { choices: 'Visibility', standalone: 'Standalone', search: 'Search', composer: 'Composer' }[
        state
      ]
      if (state === 'command') await page.getByRole('combobox', { name: 'Command search' }).focus()
      if (field) await page.getByLabel(field, { exact: true }).focus()
      await page.locator(Object.values(targets).at(-1)).first().waitFor()
      await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
      await page.waitForTimeout(250)
      const frame = await scanFrame(page, { ...index, targets }, dir + '/' + profile + '-sample-' + state)
      frames.push({ profile, state: 'sample-' + state, fixture: true, ...frame })
      for (const name of Object.keys(targets))
        if (!frame.items.some((i) => i.sample === name))
          errors.push({ profile, state, error: 'No visible sample for ' + name })
    } catch (e) {
      errors.push({ profile, state, error: e.message })
    }
  }
}
