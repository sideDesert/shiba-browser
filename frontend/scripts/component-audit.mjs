import { compareMobileSizes, inspectControls } from './component-inspect.mjs'
export { compareMobileSizes, inspectControls }
import { parse } from '@babel/parser'
import { extname } from 'node:path'
import { controlClasses, isGeometryProperty, reviewDeclaration, slugify } from './component-source.mjs'
import { inspectBorders } from './field-borders.mjs'
import { readdirSync, readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import postcss from 'postcss'
import sharp from 'sharp'
import { inkBounds } from './alignment.mjs'

export function assertCleanBuild(dir = 'dist') {
  const files = readdirSync(dir, { recursive: true }).filter((file) =>
    ['.js', '.mjs', '.html', '.css'].includes(extname(file)),
  )
  if (!files.length) throw new Error('No built assets in ' + dir)
  const markers = [
    'renderAuditSample',
    '__component_samples',
    'component-audit.mjs',
    'verify-alignment.mjs',
    'playwright-core',
    'nested.radius.',
    'icon.unmeasurable',
  ]
  for (const file of files) {
    const source = readFileSync(dir + '/' + file, 'utf8')
    if (markers.some((marker) => source.includes(marker)))
      throw new Error('Verification marker in built asset: ' + file)
  }
  return files.length
}

export function sourceIndex() {
  const files = readdirSync('src', { recursive: true })
    .filter((file) => !file.startsWith('features/playground/'))
    .sort()
  const slots = {},
    owners = {},
    styles = [],
    review = [],
    components = []
  for (const file of files) {
    const path = 'src/' + file
    if (file.startsWith('components/ui/') && file.endsWith('.tsx')) {
      components.push(path)
      const source = readFileSync(path, 'utf8')
      const { program } = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
      for (const statement of program.body) {
        if (!statement.source || !statement.source.value.startsWith('@ui-sdk/react/')) continue
        const slot = statement.source.value.slice('@ui-sdk/react/'.length)
        ;(slots[slot] ??= []).push(path)
      }
      for (const token of controlClasses(source)) {
        ;(owners[token] ??= []).push(path)
      }
    }
    if (!file.endsWith('.css')) continue
    const css = postcss.parse(readFileSync(path, 'utf8'), { from: path })
    review.push(...inspectBorders(css, path))
    css.walkRules((rule) => {
      const declarations = rule.nodes.filter((n) => n.type === 'decl' && isGeometryProperty(n.prop))
      if (!declarations.length) return
      const location = path + ':' + rule.source.start.line
      styles.push({ selector: rule.selector, location, properties: declarations.map((n) => n.prop) })
      if (!file.startsWith('components/ui/')) return
      for (const d of declarations) {
        if (reviewDeclaration(d)) {
          review.push({
            source: path + ':' + d.source.start.line,
            selector: rule.selector,
            declaration: d.toString(),
          })
        }
      }
    })
  }
  return { components, owners, slots, styles, review }
}

const raw = (png) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
export async function scanFrame(page, index, prefix) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
  const items = await page.evaluate(inspectControls, {
    owners: index.owners,
    slots: index.slots,
    styles: index.styles,
    targets: index.targets,
  })
  if (!items.length) throw new Error('No visible shared controls at ' + prefix)
  const opts = { caret: 'hide', animations: 'disabled' }
  const png = await page.screenshot({ ...opts, path: prefix + '.png' })
  const scale = await page.evaluate(() => devicePixelRatio)
  if (items.some((i) => i.icon)) {
    const hidden = await page.screenshot({
      ...opts,
      style: '.shiba-icon-button > svg, .shiba-search > svg { visibility:hidden!important }',
    })
    const [a, b] = await Promise.all([raw(png), raw(hidden)])
    for (const item of items.filter((i) => i.icon)) {
      try {
        item.ink = inkBounds(a, b, item.icon, scale)
      } catch {
        item.findings.push({ rule: 'icon.unmeasurable', level: 'review', sources: item.iconSources })
        continue
      }
      for (const axis of item.classes.includes('shiba-search') ? ['cy'] : ['cx', 'cy']) {
        const delta = item.ink[axis] - item.box[axis]
        item.checks++
        if (Math.abs(delta) > 1)
          item.findings.push({
            rule: 'ink.' + axis,
            actual: item.ink[axis],
            expected: item.box[axis],
            tolerance: 1,
            level: 'review',
            sources: item.iconSources,
          })
      }
    }
  }
  if (await page.evaluate(() => matchMedia('(hover:hover) and (pointer:fine)').matches)) {
    const sampled = new Set()
    for (const item of items.filter((i) => i.hoverable)) {
      if (sampled.has(item.hoverKey)) continue
      const { cx, cy } = item.box
      await page.mouse.move(cx, cy)
      const after = await page
        .locator(item.selector)
        .evaluate((el) => (el.matches(':hover') ? el.getBoundingClientRect().toJSON() : null))
      if (!after) continue
      sampled.add(item.hoverKey)
      item.hovered = true
      item.checks++
      const delta = Math.max(...['width', 'height', 'x', 'y'].map((k) => Math.abs(after[k] - item.box[k])))
      if (delta > 0.5) {
        const evidence = prefix + '.hover-' + sampled.size + '.png'
        await page.screenshot({ ...opts, path: evidence })
        item.findings.push({
          rule: 'hover.geometry',
          level: 'review',
          actual: delta,
          expected: 0,
          tolerance: 0.5,
          sources: item.hoverSources,
          evidence,
        })
      }
    }
    await page.mouse.move(0, 0)
  }
  const flagged = items.filter((i) => i.findings.length)
  if (flagged.length) {
    const { width, height } = await sharp(png).metadata()
    const paths = flagged
      .map(
        ({ box: b }) =>
          `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="none" stroke="#ff335f" stroke-width="1.5"/><circle cx="${b.x + 4}" cy="${b.y + 4}" r="3" fill="#ff335f"/>`,
      )
      .join('')
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width / scale} ${height / scale}">${paths}</svg>`,
    )
    await sharp(png)
      .composite([{ input: svg }])
      .toFile(prefix + '.marked.png')
    for (const [i, item] of flagged.entries()) {
      const b = item.box
      const left = Math.max(0, Math.floor((b.x - 12) * scale)),
        top = Math.max(0, Math.floor((b.y - 12) * scale))
      const crop = {
        left,
        top,
        width: Math.min(width, Math.ceil((b.right + 12) * scale)) - left,
        height: Math.min(height, Math.ceil((b.bottom + 12) * scale)) - top,
      }
      item.crop = prefix + '.issue-' + i + '.png'
      await sharp(png).extract(crop).toFile(item.crop)
    }
  }
  await writeFile(prefix + '.json', JSON.stringify(items, null, 2))
  const mobile = await page.evaluate(() => Boolean(document.querySelector('.shiba-desktop[data-mobile]')))
  return { prefix, items, mobile }
}

export async function discover(page, profile, dir, index, frames, errors) {
  const nav = page.getByRole('navigation', { name: 'Desktop shortcuts' })
  await page.getByRole('button', { name: 'Open Film club' }).waitFor()
  const entries = await nav
    .getByRole('button')
    .evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute('aria-label')).filter((name) => name && name.startsWith('Open ')),
    )
  if (!entries.length) throw new Error('No desktop shortcuts found')
  const shot = async (state) => {
    const prefix = dir + '/' + profile + '-' + state
    const frame = await scanFrame(page, index, prefix)
    frames.push({ profile, state, ...frame })
  }
  for (const entry of entries) {
    const name = entry.slice(5),
      slug = slugify(name)
    try {
      const frame = page.getByRole('region', { name: name + ' window', exact: true })
      const shortcut = nav.getByRole('button', { name: entry, exact: true })
      if ((await shortcut.getAttribute('aria-current')) !== 'true') await shortcut.click()
      await frame.locator('.desk-window-header:visible').first().waitFor()
      await page.mouse.move(0, 0)
      await shot(slug)
      const search = frame.getByRole('searchbox').first()
      if (await search.isVisible()) {
        await search.fill('Film')
        const clear = frame.getByRole('button', { name: 'Clear search', exact: true })
        await clear.waitFor()
        if (!(await page.evaluate(() => matchMedia('(pointer:coarse)').matches))) await clear.hover()
        await shot(slug + '-search')
        await clear.click()
      }
      for (const [action, key] of [
        ['Join by invite', 'join'],
        ['New room', 'new'],
      ]) {
        const trigger = frame.getByRole('button', { name: action, exact: true })
        if (!(await trigger.isVisible())) continue
        await trigger.click()
        const dialog = page.getByRole('dialog')
        const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true })
        await cancel.waitFor()
        await shot(slug + '-' + key)
        await cancel.click()
        await dialog.waitFor({ state: 'hidden' })
      }
      if (name === 'Friends') {
        const requests = frame.getByRole('tab', { name: 'Requests' }).or(frame.getByRole('button', { name: 'Requests' }))
        await requests.click()
        await frame.getByRole('list', { name: 'Sent requests' }).waitFor()
        await shot('friends-requests')
        continue
      }
      const sections = name === 'Settings'
        ? frame.locator('.settings-sidebar button').or(frame.getByRole('tablist', { name: 'Settings sections' }).getByRole('tab'))
        : frame.locator('.settings-sidebar button')
      for (const section of await sections.all()) {
        if (await section.getAttribute('aria-current') || await section.getAttribute('aria-selected') === 'true') continue
        const label = await section.innerText()
        await section.click()
        await shot(slug + '-' + slugify(label))
      }
      if (name === 'Chat') {
        await frame.getByRole('button', { name: 'Film club', exact: true }).click()
        const bubble = frame.locator('.shiba-message-body').first()
        await bubble.waitFor()
        await shot('chat-conversation')
        await bubble.hover()
        await frame.locator('.message-reply').first().click()
        await frame.getByRole('button', { name: 'Cancel reply' }).hover()
        await shot('chat-reply')
      }
    } catch (e) {
      errors.push({ profile, entry, error: e.message })
    }
  }
}

export async function finishAudit(dir, index, frames, errors, theme) {
  const app = new Set(),
    evidence = {}
  const observed = new Set(),
    kinds = {},
    findings = []
  let instances = 0,
    checks = 0
  for (const { profile, state, items, prefix, fixture } of frames) {
    for (const item of items) {
      instances++
      checks += item.checks
      for (const file of item.owners) {
        if (!index.components.includes(file) || !item.checks) continue
        observed.add(file)
        if (!fixture) app.add(file)
        ;(evidence[file] ??= {})[profile] ??= { state, selector: item.selector, screenshot: prefix + '.png' }
      }
      kinds[item.kind] = (kinds[item.kind] || 0) + 1
      for (const issue of item.findings)
        findings.push({
          profile,
          state,
          kind: item.kind,
          label: item.label,
          selector: item.selector,
          crop: item.crop,
          evidence: prefix + '.marked.png',
          ...issue,
        })
    }
  }
  const rules = {}
  for (const f of findings) rules[f.rule] = (rules[f.rule] || 0) + 1
  const corners = ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight']
  const groups = new Map()
  for (const f of findings) {
    const key =
      f.kind +
      '/' +
      (corners.includes(f.rule.split('.').at(-1)) ? f.rule.slice(0, f.rule.lastIndexOf('.')) : f.rule)
    if (!groups.has(key))
      groups.set(key, {
        key,
        level: f.level,
        states: new Set(),
        profiles: new Set(),
        actual: f.actual,
        expected: f.expected,
        sample: f.crop,
      })
    const group = groups.get(key)
    group.states.add(f.state)
    group.profiles.add(f.profile)
  }
  const examples = [...groups.values()].map((g) => ({ ...g, states: [...g.states], profiles: [...g.profiles] }))
  for (const profile of new Set(frames.map((f) => f.profile))) {
    const missing = index.components.filter((f) => !evidence[f] || !evidence[f][profile])
    if (missing.length) errors.push({ profile, missing })
  }
  const mobileSizes = compareMobileSizes(frames)
  errors.push(...mobileSizes.gaps.filter(gap => gap.required))
  const summary = {
    mobileSizes: Object.fromEntries(Object.entries(mobileSizes).map(([key, rows]) => [key, rows.length])),
    inApp: app.size,
    fixtureOnly: observed.size - app.size,
    dir,
    theme,
    assetsChecked: index.assetsChecked,
    rules,
    examples,
    states: frames.length,
    instances,
    checks,
    observed: observed.size,
    total: index.components.length,
    failures: findings.filter((f) => f.level === 'error').length,
    review: findings.filter((f) => f.level === 'review').length,
    staticReview: index.review.length,
    errors,
  }
  await writeFile(
    dir + '/report.json',
    JSON.stringify(
      {
        summary,
        mobileSizes,
        kinds,
        evidence,
        unobserved: index.components.filter((f) => !observed.has(f)),
        findings,
        staticReview: index.review,
        frames,
      },
      null,
      2,
    ),
  )
  console.log(JSON.stringify(summary))
  process.exitCode = errors.length ? 2 : summary.failures || mobileSizes.mismatches.length ? 1 : 0
}
