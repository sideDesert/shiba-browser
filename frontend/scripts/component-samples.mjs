import { pcmPlugin } from './pcm.ts'
import { build } from 'vite'
import { scanFrame } from './component-audit.mjs'

async function bundle() {
  const result = await build({
    configFile: false,
    plugins: [pcmPlugin],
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
  }
}
let built
const states = {
  hardware: {
    'app-base': '.app-base',
    'os-tooltip': '.os-tooltip-trigger',
    'hibari-logo': '.app-face svg',
    'glyph-portrait': '.glyph-portrait',
    'glyph-input': '.glyph-input',
    'glyph-screen': '.shiba-screen',
    'glyph-text': '.glyph-text',
    'analog-button': '.analog-button',
    'analog-slider': '.analog-slider:has(input[type=range])',
    toggle: '[data-slot=toggle][aria-pressed=true]',
  },
  account: {
    'brand-mark': 'img[src$="shiba-mark.webp"]',
    'count-badge': '.shiba-count-badge',
    checkbox: '[role=checkbox]',
    feedback: 'p[role=status]',
    'photo-input': 'input[type=file]',
    'ticket-button': '.ticket-button',
  },
  directory: {
    'message-log': '[role=log]',
    'person-row': 'li:has(.shiba-person-name)',
    avatar: '.shiba-avatar',
    'invite-code-field': 'input[readonly]',
    'invite-qr': 'figure:has(svg)',
    'person-rows-skeleton': '.shiba-skeleton-art > div',
    skeleton: '.shiba-skeleton-block',
  },
  upload: { 'photo-input': '.shiba-photo-overlay:focus-within' },
  choices: { tabs: '[role=tablist]' },
  tooltip: { 'icon-tooltip-button': 'button[aria-label="More information"]', tooltip: '.shiba-tooltip' },
  standalone: { input: '[data-shiba-field]:focus' },
  search: { 'search-field': '.shiba-search:focus-within' },
  toast: { toast: '.action-toast' },
}
export async function samples(page, profile, dir, index, frames, errors) {
  const { js } = await (built ??= bundle())
  const url = new URL('/__component_samples', page.url()).href
  const styles = await page.locator('link[rel="stylesheet"]').evaluateAll(links => links.map(link => link.outerHTML).join(''))
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">${styles}<body style="background:var(--workbench);color:var(--text)"><main style="display:grid;grid-template-columns:minmax(0,1fr);gap:16px;width:min(100%,390px);padding:24px;margin:auto"></main></body>`,
    }),
  )
  await page.goto(url)
  await page.addScriptTag({ content: js })
  for (const [state, targets] of Object.entries(states)) {
    try {
      await page.mouse.move(0, 0)
      await page.evaluate((s) => window.renderAuditSample(s), state)
      if (state === 'toast') await page.getByText('Notify', { exact: true }).click()
      if (state === 'tooltip') {
        await page.locator(targets['icon-tooltip-button']).waitFor()
        await page.keyboard.press('Tab')
        await page.locator(targets['icon-tooltip-button']).focus()
        if (!(await page.locator(targets.tooltip).isVisible()))
          await page.locator(targets['icon-tooltip-button']).hover()
      }
      if (state === 'account' || state === 'upload') await page.locator('input[type=file]').focus()
      const field = { standalone: 'Standalone', search: 'Search' }[
        state
      ]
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
