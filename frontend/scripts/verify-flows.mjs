import { coverage, gaps } from './flow-coverage.mjs'
import { paths } from './flow-paths.mjs'
import { compareCrop } from './alignment.mjs'
import { parseArgs } from 'node:util'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, devices, webkit } from 'playwright-core'
import { startSocialPreview, stopSocialPreview, reset, match } from '../test/browser/social-preview.mjs'
import { flows } from './flows.mjs'

const profiles = {
  desktop: { viewport: { width: 1320, height: 840 } },
  iphone: devices['iPhone 15'],
  ipad: devices['iPad Pro 11'],
  narrow: { viewport: { width: 800, height: 800 } },
}
const {
  positionals: requested,
  values: { baseline, light },
} = parseArgs({ allowPositionals: true, options: { baseline: { type: 'string' }, light: { type: 'boolean' } } })
for (const name of requested) if (!Object.hasOwn(profiles, name)) throw Error('Unknown profile ' + name)
await mkdir('../tmp', { recursive: true })
const dir = await mkdtemp(resolve('../tmp/flows-'))
console.log(dir)
let fixture
const origin = await startSocialPreview(() => fixture)
const results = []
async function run(profile) {
  const options = profiles[profile]
  const browser = await (options.hasTouch ? webkit : chromium).launch()
  let page, graph, previous
  const errors = []
  const actions = []
  async function restart() {
    await page?.context().close()
    fixture = {
      ...reset(),
      accepted: true,
      messageTime: '2026-01-02T12:00:00Z',
      notifications: [],
      groupMessages: [
        {
          id: crypto.randomUUID(),
          user_id: match.id,
          user: match,
          content: 'Hey there',
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
    }
    page = await browser.newPage({
      ...options,
      colorScheme: light ? 'light' : 'dark',
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
    })
    await page.clock.setFixedTime(new Date(fixture.messageTime))
    await page.exposeFunction('recordAction', (name) => actions.push(name))
    await page.addInitScript(() => {
      for (const type of ['click', 'input'])
        document.addEventListener(
          type,
          (event) => {
            const el = event.target.closest('button,input,textarea,[role=tab],[role=radio],a[href]')
            if (el) window.recordAction(el.ariaLabel || el.innerText || el.placeholder || el.title || el.tagName)
          },
          true,
        )
    })
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
    graph = flows(page, origin, options.hasTouch, fixture)
    await page.goto(origin)
    await graph.rooms.ready()
  }
  try {
    await restart()
    for (const path of paths(graph)) {
      const image = (light ? 'light-' : '') + profile + '-' + path.slice(-2).join('-') + '.png'
      let step = 0
      try {
        // A sibling must not inherit a previous branch's mutations or open dialogs.
        if (previous && previous.length === path.length - 1 && previous.every((n, i) => n === path[i]))
          step = previous.length - 1
        else if (path.length > 1) await restart()
        for (; step < path.length - 1; step++) {
          const next = path[step + 1]
          actions.length = 0
          await graph[path[step]].edges[next]()
          await graph[next].ready()
        }
        await page.evaluate(async () => {
          await document.fonts.ready
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          await Promise.allSettled(
            document
              .getAnimations()
              .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime < 1000)
              .map((a) => a.finished),
          )
        })
        previous = path
      } catch (e) {
        previous = null
        errors.push(path[step] + ' -> ' + path[step + 1] + ': ' + e.message.slice(0, 280))
      }
      await page.screenshot({ path: dir + '/' + image, scale: 'css', animations: 'disabled' })
      const review = await page.evaluate(inspect)
      errors.push(...review.failures)
      const result = {
        profile,
        path,
        image,
        reached: previous !== null,
        errors: errors.splice(0),
        controls: review.controls,
        actions: actions.splice(0),
      }
      if (baseline) {
        try {
          result.comparison = await compareCrop(
            resolve(baseline, image),
            dir + '/' + image,
            dir + '/diff-' + image,
          )
          if (result.comparison.changed || result.comparison.resized) result.errors.push('Screenshot changed')
        } catch (e) {
          result.errors.push('Cannot compare baseline: ' + e.message)
        }
      }
      results.push(result)
      if (result.errors.length) console.error(image, result.errors)
    }
  } finally {
    await browser.close()
  }
}
function inspect() {
  const failures = [],
    controls = []
  if (document.documentElement.scrollWidth > innerWidth + 1) failures.push('Horizontal page overflow')
  for (const el of document.querySelectorAll('button,input,textarea,[role=tab],[role=radio],a[href]')) {
    const b = el.getBoundingClientRect()
    if (!b.width || !b.height || getComputedStyle(el).visibility === 'hidden') continue
    const name = el.ariaLabel || el.innerText || el.placeholder || el.title || el.tagName
    controls.push(name)
    if (el.matches('[data-size=shortcut]')) {
      for (const child of el.children) {
        const c = child.getBoundingClientRect()
        if (c.top < b.top - 1 || c.bottom > b.bottom + 1 || c.left < b.left - 1 || c.right > b.right + 1)
          failures.push(name + ' content overflow')
      }
    }
  }
  return { failures, controls }
}
try {
  for (const profile of requested.length ? requested : Object.keys(profiles)) await run(profile)
} finally {
  await stopSocialPreview()
  await writeFile(dir + '/report.json', JSON.stringify(results, null, 2))
  await writeFile(dir + '/coverage.json', JSON.stringify(coverage(results), null, 2))
  const entries = results.map(
    ({ profile, path, image, errors, comparison }) =>
      '<figure><figcaption>' +
      profile +
      ' · ' +
      path.join(' → ') +
      (errors.length ? ' ❌' : '') +
      '</figcaption><a href="' +
      image +
      '"><img loading="lazy" src="' +
      image +
      '"></a>' +
      (comparison?.changed ? '<a href="diff-' + image + '">Inspect diff</a>' : '') +
      '</figure>',
  )
  await writeFile(
    dir + '/index.html',
    '<!doctype html><meta charset="utf-8"><style>body{background:#201d23;color:#fff;font:16px system-ui}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr))}img{width:100%}figure{margin:12px}figcaption{margin-bottom:8px}</style><h1>Shiba flow review</h1><p>Inspect each screenshot. Open coverage.json for the transition map and controls needing review.</p><details><summary>Known gaps</summary>' +
      Object.entries(gaps)
        .map(([area, detail]) => '<p>' + area + ' — ' + detail + '</p>')
        .join('') +
      '</details><main>' +
      entries.join('') +
      '</main>',
  )
}
const failed = results.filter((r) => r.errors.length)
console.log(results.length, 'captures,', failed.length, 'failures')
if (failed.length) process.exitCode = 1
