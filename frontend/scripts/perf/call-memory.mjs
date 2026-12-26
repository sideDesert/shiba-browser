import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import { navigateCall, openCallNavigation } from '../../test/browser/call-navigation.mjs'
import { observeMemory } from './memory.mjs'

const [output, directory] = process.argv.slice(2)
if (!output) throw Error('Usage: node scripts/perf/call-memory.mjs <output.json> [static-fixture-directory]')

const engine = { launch: () => chromium.launch({ executablePath: process.env.SHIBA_CHROMIUM }) }

async function openStatic(t) {
  const outDir = resolve(directory)
  const server = await preview({
    configFile: false, envFile: false, publicDir: false, root: outDir, build: { outDir },
    preview: { host: '127.0.0.1', port: 0, open: false },
  })
  t.after(() => server.close())
  const browser = await engine.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1320, height: 840 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  page.on('pageerror', error => assert.fail(error.message))
  await page.goto(server.resolvedUrls.local[0])
  assert.equal(await page.locator('meta[name="shiba-fixture"]').getAttribute('content'), 'call-production')
  return page
}

test('BrowserCall retention across one warm-up and three measured calls', async t => {
  const page = directory ? await openStatic(t) : await openCallNavigation(t, engine)
  const browser = page.context().browser()
  await page.getByText('Late Show', { exact: true }).first().waitFor()
  const memory = await observeMemory(page)
  const rows = []
  const report = {
    journey: 'call-memory', engine: browser.browserType().name(), version: browser.version(),
    viewport: page.viewportSize(), rows, complete: false,
    fixture: directory ? 'production-static' : 'development-server',
    entry: directory ? await page.locator('meta[name="shiba-entry"]').getAttribute('content') : '/call-navigation.js',
    notes: [
      'Standalone BrowserCall with fake transport, synthetic remote Web Audio and simulated mic.',
      'Cycle 0 warms caches. Each cycle appends one message to the preview DM history.',
      'The fixture stops its track and closes the audio context when the app detaches. No forced GC.',
    ],
  }
  async function sample(name) {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const media = await page.evaluate(() => window.callMedia)
    rows.push({ name, media, memory: await memory.sample(name) })
  }
  try {
    await sample('initial')
    for (let cycle = 0; cycle <= 3; cycle++) {
      await navigateCall(page, 'Still here ' + cycle, phase => sample(phase + '-' + cycle))
    }
    report.complete = true
  } finally {
    report.memory = await memory.stop()
    await writeFile(output, JSON.stringify(report, null, 2) + '\n')
  }
})
