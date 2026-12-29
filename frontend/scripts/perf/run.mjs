import { mutedPage } from '../muted-page.mjs'
import { chromium, webkit, devices } from 'playwright-core'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { signIn, conversation, outputDirectory } from '../preview.mjs'
import { startSocialPreview, stopSocialPreview, match } from '../../test/browser/social-preview.mjs'
import { instrument, summarize } from './measure.mjs'
import { observe } from './diagnostics.mjs'

const profiles = {
  laptop: { width: 1280, height: 800, scale: 1 },
  notebook: { width: 1366, height: 768, scale: 1.25 },
  phone: { width: 390, height: 844, scale: 2, touch: true },
  compact: { width: 360, height: 740, scale: 2, touch: true },
  landscape: { width: 844, height: 390, scale: 2, touch: true },
  tablet: { width: 820, height: 1180, scale: 2, touch: true },
  webkit: { width: 390, height: 844, scale: 1, touch: true, webkit: true },
  iphone: { ...devices['iPhone 15'].viewport, scale: 3, touch: true, webkit: true },
  ipad: { width: 1194, height: 834, scale: 2, touch: true, webkit: true },
}
const full = ['settings', 'lounge', 'history', 'sidedesert', 'calls', 'responsiveness']
const brief = ['resize', 'api', 'launch', 'chat', 'terminal', 'idle', 'dial', 'immediate', 'retention']
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    profile: { type: 'string', default: 'laptop' }, runs: { type: 'string', default: '1' },
    out: { type: 'string' }, cpu: { type: 'string', default: '1' },
    latency: { type: 'string', default: '0' }, bandwidth: { type: 'string', default: '0' },
    delay: { type: 'string', default: '0' }, cycles: { type: 'string', default: '1' },
    traffic: { type: 'boolean' }, civo: { type: 'boolean' }, gzip: { type: 'boolean' },
    collect: { type: 'boolean' }, memory: { type: 'boolean' }, film: { type: 'boolean' }, light: { type: 'boolean' }, trace: { type: 'boolean' }, shots: { type: 'string' }, eager: { type: 'boolean' },
  },
})
if (values.memory && (values.film || values.trace || values.shots)) throw Error('Run memory diagnostics separately')
const requested = positionals.length ? positionals : full
for (const name of requested) if (![...full, ...brief].includes(name)) throw Error('Unknown journey ' + name)
if (!Object.hasOwn(profiles, values.profile)) throw Error('Unknown profile ' + values.profile)
const profile = profiles[values.profile]
const { width, height, scale, touch = false } = profile
const engine = profile.webkit ? webkit : chromium
if (values.gzip && values.civo) throw Error('Civo mode uses the release server compression settings')
if (values.gzip && !values.traffic) throw Error('--gzip requires --traffic')
if (values.traffic && (profile.webkit || values.memory || values.film || values.trace || values.shots))
  throw Error('Run --traffic separately on Chromium')
const trafficTools = values.traffic && await import('./traffic.mjs')
if (values.collect && (!values.memory || profile.webkit || requested.length !== 1 || requested[0] !== 'retention'))
  throw Error('Collection requires --memory and the Chromium retention journey')
const settings = { ...values }
for (const name of ['runs', 'cpu', 'latency', 'bandwidth', 'delay', 'cycles']) {
  const n = Number(values[name])
  const count = ['runs', 'cycles'].includes(name)
  if (!Number.isFinite(n) || n < (count || name === 'cpu' ? 1 : 0) || (count && !Number.isInteger(n))) throw Error('Invalid ' + name)
  settings[name] = n
}
const shots = (values.shots ?? '').split(',')
const dir = values.out ? resolve(values.out) : await outputDirectory('performance')
await mkdir(dir, { recursive: true })
console.log(dir)
let fixture = { ...conversation(match), notifications: [] }

async function transitions({ page, step, button }) {
  const press = touch ? 'tap' : 'click'
  const open = async () => {
    await button('Settings')[press]()
    await page.locator('.sv-back[aria-hidden=false] .rig-wheel:not([inert])').waitFor()
  }
  const close = async () => {
    await button('Return to desktop')[press]()
    await page.locator('.hibari-console[data-open=false]:not([data-moving]) .desktop-dock button[aria-label=Settings]').waitFor()
  }
  await step('settings-open', open, 800)
  for (let index = 0; index < settings.cycles; index++) {
    const suffix = index ? '-' + (index + 1) : ''
    await step('settings-close' + suffix, close, 150)
    await step('settings-reopen' + suffix, open, 800)
  }
}

async function trial(origin, journey, run) {
  const module = full.includes(journey) || journey === 'resize' || journey === 'api' || journey === 'retention' || journey === 'dial' || journey === 'immediate' ? await import('./' + journey + '.mjs') : {}
  const prefix = [values.profile, journey, run].join('-')
  const path = suffix => resolve(dir, prefix + suffix)
  const log = path('.jsonl')
  const enginePath = profile.webkit ? process.env.SHIBA_WEBKIT : process.env.SHIBA_CHROMIUM
  const browser = await engine.launch({ executablePath: enginePath, timeout: 60000 })
  const errors = []
  const responses = []
  const status = { prefix, profile, journey, run, settings, errors, responses, engine: engine.name(), version: browser.version() }
  const rows = []
  const samples = []
  let page, diagnostics, memory, traffic, current = 'start'
  const failure = error => errors.push(settings.traffic ? current + ' failed' : error.message)
  if (settings.traffic) {
    status.settings = { ...settings }
    delete status.settings.out
  }
  try {
    fixture = { ...conversation(match), notifications: [], messageTime: '2026-01-02T12:00:00Z' }
    if (module.prepare) module.prepare(fixture)
    page = await mutedPage(browser, {
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch,
      timezoneId: 'UTC', colorScheme: settings.light ? 'light' : 'dark', reducedMotion: 'no-preference',
    })
    page.setDefaultTimeout(45000)
    page.on('pageerror', failure)
    page.on('response', response => {
      if (response.status() >= 400) {
        const url = new URL(response.url())
        responses.push([current, response.status(), settings.traffic ? trafficTools.endpoint(url, origin) : url.pathname])
      }
    })
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.protocol.startsWith('http') && url.origin !== origin) errors.push(settings.traffic ? 'External request' : 'Unexpected request to ' + url.origin)
    })
    await signIn(page, origin)
    await page.addInitScript(instrument)
    diagnostics = await observe(page, settings, path('.trace.json.gz'))
    if (settings.traffic) traffic = await trafficTools.observeTraffic(page, origin, () => current)
    if (settings.memory) {
      const { observeMemory } = await import('./memory.mjs')
      memory = await observeMemory(page)
    }
    const collector = settings.collect && await page.context().newCDPSession(page)
    const button = name => page.getByRole('button', { name, exact: true })
    await writeFile(log, '')
    async function step(name, action, settle = 0) {
      current = name
      if (name !== 'desktop') {
        await diagnostics.sample()
        await page.evaluate(name => window.shibaBench.begin(name), name)
      }
      await action()
      const actionEnd = await page.evaluate(() => performance.now())
      if (settle) await page.waitForTimeout(settle)
      const raw = await page.evaluate(() => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(window.shibaBench.end())))))
      raw.actionEnd = actionEnd
      if (traffic) for (const resource of raw.resources) resource[2] = resource[2].startsWith('/api/') ? 'api' : 'asset'
      const metrics = { ...summarize(raw), ...await diagnostics.sample() }
      if (collector && name.startsWith('retention-idle-')) {
        await collector.send('HeapProfiler.collectGarbage')
        await collector.send('HeapProfiler.collectGarbage')
      }
      if (memory) metrics.memory = await memory.sample(name)
      rows.push(metrics)
      samples.push({ raw, metrics })
      await appendFile(log, JSON.stringify({ raw, metrics }) + '\n')
      console.log(prefix, name, 'step', metrics.duration, 'input to result', metrics.inputToResult, 'event', metrics.worstInteraction,
        'gap', metrics.worstGap, 'task', metrics.TaskDuration, 'slide', metrics.clickToSlide, 'ready', metrics.clickToReady)
      if (shots.includes('all') || shots.includes(name)) await page.screenshot({ path: path('-' + name + '.png'), scale: 'css' })
    }
    await step('desktop', async () => {
      await Promise.all([
        !settings.eager && page.waitForRequest(origin + '/api/notifications', { timeout: 60000 }),
        page.goto(origin, { waitUntil: 'commit', timeout: 60000 }),
      ])
      await button('Lounge').waitFor()
    })
    if (settings.film) status.timeOrigin = await page.evaluate(() => performance.timeOrigin)
    if (settings.delay) await step('delay', async () => {}, settings.delay)
    const context = { page, step, button, touch, fixture, cycles: settings.cycles }
    if (journey === 'launch' || journey === 'settings') await transitions(context)
    if (journey === 'chat') {
      await step('lounge-open', async () => {
        await button('Lounge')[touch ? 'tap' : 'click']()
        await page.locator('.aq-bubble').first().waitFor()
        await page.getByRole('textbox', { name: 'Message', exact: true }).waitFor()
      })
      await step('lounge-type', async () => {
        const input = page.getByRole('textbox', { name: 'Message', exact: true })
        await input.pressSequentially('Film night on Friday?')
        if (await input.inputValue() !== 'Film night on Friday?') throw Error('Lost keystrokes')
      })
    }
    if (journey === 'terminal') await step('sidedesert-open', async () => {
      await button('Sidedesert')[touch ? 'tap' : 'click']()
      await page.getByLabel('Terminal command', { exact: true }).waitFor()
    })
    if (module.explore) await module.explore(context)
    if (journey === 'idle' || journey === 'launch' && settings.cycles > 1) {
      await step('idle', async () => {}, 30000)
      if (journey === 'launch') {
        await step('return', async () => {
          await button('Return to desktop')[touch ? 'tap' : 'click']()
          await button('Settings').waitFor()
        })
        await step('desktop-idle', async () => {}, 30000)
      }
    }
  } catch (error) {
    if (settings.traffic) failure(error)
    else errors.push(current + ' ' + error.message)
    if (page && !settings.traffic) await page.screenshot({ path: path('-failed.png'), scale: 'css', timeout: 6000 }).catch(() => {})
  } finally {
    if (samples.length && page && !page.isClosed()) {
      try {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        await page.waitForTimeout(250)
        const late = await page.evaluate(() => window.shibaBench.lateEntries())
        for (const { raw, metrics } of samples) {
          for (const [name, entries] of Object.entries(late)) {
            raw[name] = entries.filter(([at]) => at >= raw.start && at < raw.end)
          }
          Object.assign(metrics, summarize(raw))
        }
        await writeFile(log, samples.map(sample => JSON.stringify(sample) + '\n').join(''))
      } catch (error) { failure(error) }
    }
    if (memory) {
      try {
        status.memory = await memory.stop()
      } catch (error) { failure(error) }
    }
    if (traffic) {
      try {
        status.traffic = await traffic.stop()
      } catch (error) { failure(error) }
    }
    if (diagnostics) await diagnostics.stop().catch(failure)
    await browser.close()
    await writeFile(path('.json'), JSON.stringify({ ...status, rows }, null, 2) + '\n')
    if (errors.length) {
      console.error(prefix, errors)
      process.exitCode = 1
    }
  }
}

let proxy
try {
  const serve = settings.civo && (await import('./civo-preview.mjs')).civoPreview
  const server = await startSocialPreview(() => fixture, serve)
  if (settings.gzip) {
    const { gzipPreview } = await import('./gzip-preview.mjs')
    proxy = await gzipPreview(server)
  }
  const origin = proxy ? proxy.origin : server
  const preview = await fetch(origin, { headers: { cookie: 'shiba_access=test-session' } })
  if (!preview.ok || preview.redirected) throw Error('Could not prepare authenticated preview')
  await preview.text()
  for (let run = 1; run <= settings.runs; run++) {
    for (const journey of requested) await trial(origin, journey, run)
  }
} finally {
  if (proxy) await proxy.close()
  await stopSocialPreview()
}
