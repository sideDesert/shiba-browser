import { mutedPage } from './muted-page.mjs'
import { outputDirectory, signIn, profiles as deviceProfiles, withProfile, conversation } from './preview.mjs'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { devices } from 'playwright-core'
import { host, startSocialPreview, stopSocialPreview } from '../test/browser/social-preview.mjs'
import { parseArgs } from 'node:util'
import { captureAlignment, compareCrop, composer } from './alignment.mjs'

const { desktop, narrow, iphone, ipad } = deviceProfiles(2)
const profiles = { desktop, narrow, iphone, ipad }
const phone = width => ({ ...devices['iPhone 15'], viewport: { width, height: 844 } })
const {
  positionals: requested,
  values: { baseline, light, components },
} = parseArgs({
  allowPositionals: true,
  options: { components: { type: 'boolean' }, baseline: { type: 'string' }, light: { type: 'boolean' } },
})
const shortDesktop = { viewport: { width: 800, height: 390 }, deviceScaleFactor: 2 }
if (!components) Object.assign(profiles, { phone320: phone(320), phone402: phone(402), shortDesktop, shortWebkit: shortDesktop })
if (requested.some((name) => !Object.hasOwn(profiles, name)))
  throw new Error('Expected: ' + Object.keys(profiles).join(', '))
if (components && baseline) throw new Error('Use --baseline with verify:alignment')
const audit = components ? await import('./component-audit.mjs') : null
const index = audit ? { ...audit.sourceIndex(), assetsChecked: audit.assertCleanBuild() } : null
if (components) {
  const { fieldUtilities } = await import('./field-borders.mjs')
  index.review.push(...await fieldUtilities())
}
const dir = await outputDirectory(audit ? 'components' : 'alignment')
const frames = [], errors = []
const fixture = { ...conversation(host), sent: Boolean(audit) }
const origin = await startSocialPreview(() => fixture)
const run = profile => withProfile(profile, profiles[profile], light, async (browser, options) => {
  const page = await mutedPage(browser, options)
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push({ profile, error: e.message }))
  await signIn(page, origin)
  await Promise.all([
    page.waitForResponse(response => response.url() === origin + '/api/notifications' && response.ok()),
    page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 30000 }),
  ])
  if (audit) {
    await audit.discover(page, profile, dir, index, frames, errors)
    const { samples } = await import('./component-samples.mjs')
    return await samples(page, profile, dir, index, frames, errors)
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  const activate = (node) => (options.hasTouch ? node.tap() : node.click())
  let rest
  const capture = async (state, spec) => {
    const name = profile + '-' + state
    if (rest && spec.elements.send)
      spec.rules.push(['send.cx', rest.send.cx], ['send.cy', rest.send.cy], ['field.bottom', rest.field.bottom])
    const result = await captureAlignment(page, spec, dir + '/' + name)
    if (state === 'rest') rest = result.boxes
    if (baseline)
      result.comparison = await compareCrop(
        resolve(baseline, name + '.crop.png'),
        result.prefix + '.crop.png',
        result.prefix + '.diff.png',
      )
    frames.push({ profile, state, ...result })
  }
  await activate(button('Lounge'))
  const bubble = page.locator('.aq-bubble').first()
  await bubble.waitFor()
  await capture('rest', composer(false))
  if (!options.hasTouch) await bubble.hover()
  await activate(button('Reply to You'))
  await button('Cancel reply').waitFor()
  await capture('reply', composer(true))
  await page.getByRole('textbox', { name: 'Message' }).fill('First line')
  await capture('draft', composer(true))
  await activate(button('Cancel reply'))
})
try {
  for (const profile of requested.length ? requested : Object.keys(profiles)) {
    try {
      await run(profile)
    } catch (e) {
      errors.push({ profile, error: e.message })
    }
  }
} finally {
  await stopSocialPreview()
}
if (audit) await audit.finishAudit(dir, index, frames, errors, light ? 'light' : 'dark')
else {
  const failures = frames.flatMap(({ profile, state, checks }) =>
    checks.filter((c) => !c.pass).map((c) => ({ profile, state, ...c })),
  )
  const changes = frames
    .filter((f) => f.comparison && (f.comparison.changed || f.comparison.resized))
    .map(({ profile, state, comparison }) => ({ profile, state, ...comparison }))
  const summary = {
    dir,
    theme: light ? 'light' : 'dark',
    changes,
    frames: frames.length,
    checks: frames.reduce((n, f) => n + f.checks.length, 0),
    failures,
    errors,
  }
  await writeFile(dir + '/report.json', JSON.stringify({ ...summary, frames }, null, 2))
  console.log(JSON.stringify(summary))
  process.exitCode = errors.length ? 2 : failures.length || changes.length ? 1 : 0
}
