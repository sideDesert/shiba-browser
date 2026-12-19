import { notifications } from './notification-alignment.mjs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, devices, webkit } from 'playwright-core'
import { host, reset, roomId, startSocialPreview, stopSocialPreview } from '../test/browser/social-preview.mjs'
import { parseArgs } from 'node:util'
import { captureAlignment, compareCrop, composer, toolbar, rooms, friends, cinema, shortcuts } from './alignment.mjs'

const profiles = {
  desktop: { viewport: { width: 1320, height: 840 }, deviceScaleFactor: 2 },
  narrow: { viewport: { width: 800, height: 800 }, deviceScaleFactor: 2 },
  iphone: devices['iPhone 15'],
  ipad: devices['iPad Pro 11'],
}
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
const root = resolve('../tmp')
await mkdir(root, { recursive: true })
const dir = await mkdtemp(root + (audit ? '/components-' : '/alignment-'))
const frames = [],
  errors = []
const fixture = {
  ...reset(),
  accepted: true,
  sent: Boolean(audit),
  groupMessages: [
    {
      id: crypto.randomUUID(),
      user_id: host.id,
      user: host,
      content: 'Hey there',
      created_at: '2026-01-01T00:00:00Z',
    },
  ],
}
const origin = await startSocialPreview(() => fixture)
async function run(profile) {
  const options = profiles[profile]
  const browser = await (options.hasTouch || profile === 'shortWebkit' ? webkit : chromium).launch()
  try {
    const page = await browser.newPage({ ...options, colorScheme: light ? 'light' : 'dark' })
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => errors.push({ profile, error: e.message }))
    await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])
    await page.goto(origin)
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
    await button('Open Film club').waitFor()
    await capture('shortcuts', shortcuts(await page.locator('.shiba-desktop[data-mobile]').count() > 0))
    if (options === shortDesktop) {
      const last = button('Open Settings')
      await last.scrollIntoViewIfNeeded()
      const reachable = await last.evaluate(button => {
        const rail = button.parentElement
        return rail.scrollTop > 0 && button.getBoundingClientRect().bottom <= rail.getBoundingClientRect().bottom + 0.5
      })
      if (!reachable) throw Error('Settings must scroll fully into view in the shortcut rail')
      await last.click()
      await page.getByRole('region', { name: 'Settings window' }).waitFor()
      return
    }
    await capture('rooms', rooms)
    await activate(button('Open Friends'))
    await page.locator('.people-settings').getByText('Aya', { exact: true }).waitFor()
    await capture('friends', friends)
    await activate(button('Open Chat'))
    const chat = page.getByRole('region', { name: 'Chat window' })
    const group = chat.getByRole('button', { name: 'Film club', exact: true })
    await group.waitFor()
    await capture('filters', toolbar)
    await activate(group)
    const bubble = chat.locator('.shiba-message-body')
    await bubble.waitFor()
    await capture('rest', composer(false))
    if (!options.hasTouch) await bubble.hover()
    await activate(chat.locator('.message-reply'))
    const cancel = button('Cancel reply')
    await cancel.waitFor()
    if (!options.hasTouch) await cancel.hover()
    await capture('reply', composer(true))
    await chat.getByRole('textbox', { name: 'Message' }).fill('First line\nSecond line')
    await capture('draft', composer(true))
    await activate(cancel)
    await cancel.waitFor({ state: 'hidden' })
    fixture.room.screening_viewers = 1
    await page.goto(origin + '/rooms/' + roomId)
    await button('Join call').waitFor()
    await activate(button('Back to Cinema'))
    const search = page.getByRole('searchbox', { name: 'Search your rooms' })
    await button('Return to screening').waitFor()
    await capture('cinema', cinema)
    await search.fill('absent')
    await page.getByText('No matching rooms', { exact: true }).waitFor()
    await search.fill('Film')
    await page.locator('.cinema-directory-main').getByText('Film club', { exact: true }).waitFor()
    await capture('cinema-search', cinema)
    await activate(button('Return to screening'))
    await button('Back to Cinema').waitFor()
    delete fixture.room.screening_viewers
    if (['phone320', 'phone402', 'desktop'].includes(profile)) {
      await notifications({ page, fixture, origin, activate, capture, mobile: options.hasTouch })
    }
  } finally {
    await browser.close()
  }
}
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
