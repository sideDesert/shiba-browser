import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { testPage } from './fixture.mjs'
import { assertCleanBuild, compareMobileSizes, inspectControls, scanFrame, sourceIndex } from '../../scripts/component-audit.mjs'

test('discovers instances without a page-specific selector and catches actual painted offsets', async (t) => {
  const dir = await mkdtemp(tmpdir() + '/shiba-components-')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const page = await testPage(t, { deviceScaleFactor: 2, viewport: { width: 480, height: 240 } })
  const index = sourceIndex()
  await page.setContent(`<style>
    .shiba-photo-overlay {display:block; width:120px; padding:3px; border:1px solid; border-radius:6px}
    .shiba-photo-overlay span {display:block;height:20px;background:black;border-radius:2px}
    .shiba-icon-button {width:44px;height:44px;padding:0;display:grid;place-items:center;border:8px solid transparent;background-clip:padding-box}
    svg {display:block}
  </style>
  <div class="shiba-photo-overlay"><span data-checked></span></div>
  <div class="shiba-photo-overlay" style="display:none"><span data-checked></span></div>
  <button class="shiba-icon-button"><svg width="20" height="20"><rect x="5" y="5" width="10" height="10"/></svg></button>`)
  const clean = await scanFrame(page, index, dir + '/clean')
  assert.equal(clean.items.length, 2)
  assert.deepEqual(
    clean.items.flatMap((i) => i.findings),
    [],
  )
  await page.addStyleTag({
    content: '.shiba-photo-overlay span {border-radius:4px} svg rect {transform:translateX(3px)}',
  })
  const broken = await scanFrame(page, index, dir + '/broken')
  const findings = broken.items.flatMap((i) => i.findings)
  assert.ok(findings.some((f) => f.rule === 'nested.radius.TopRight' && f.expected === 2 && f.actual === 4))
  assert.ok(findings.some((f) => f.rule === 'ink.cx' && f.actual - f.expected === 3))
  assert.ok((await stat(dir + '/broken.marked.png')).size > 0)
  await page.setContent('<div data-slot="button">First</div><div data-slot="button">Second</div>')
  const slots = await page.evaluate(inspectControls, index)
  assert.equal(slots.length, 2)
  assert.ok(slots.every((item) => item.owners.includes('src/components/ui/button.tsx')))
})

test('excludes hidden, offscreen and covered controls and reports inconsistent peers', async (t) => {
  const page = await testPage(t)
  await page.setContent(`<style>button{height:36px;width:80px;border:1px solid black;border-radius:6px}</style>
 <button class="shiba-icon-button">A</button><button class="shiba-icon-button" style="border-radius:2px">B</button>
 <button class="shiba-icon-button" style="position:absolute;left:-300px">Offscreen</button>
 <button class="shiba-icon-button" style="position:absolute;top:100px;left:0">Covered</button>
 <div style="position:absolute;top:100px;left:0;width:150px;height:50px;background:red"></div>`)
  const items = await page.evaluate(inspectControls, sourceIndex())
  assert.deepEqual(
    items.map((i) => i.label),
    ['A', 'B'],
  )
  assert.ok(items[1].findings.some((f) => f.rule === 'siblings.radius' && f.actual === 2 && f.expected === 6))
})

test('rejects verification code in production output', async (t) => {
  const dir = await mkdtemp(tmpdir() + '/shiba-build-')
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeFile(dir + '/client.js', 'const test = false')
  assert.equal(assertCleanBuild(dir), 1)
  await writeFile(dir + '/server.mjs', "import 'playwright-core'")
  assert.throws(() => assertCleanBuild(dir), error => error.message.includes('Verification marker'))
})

test('samples require visible geometry and preserve computed focus evidence', async (t) => {
  const page = await testPage(t)
  await page.setContent(`<style>
    :root {--field-focus:blue}
    input:focus {border:1px solid orange;outline:2px solid orange;outline-offset:2px;box-shadow:0 0 0 1px orange}
    </style>
    <time>09:00</time><p hidden role="status">Hidden</p><input data-shiba-field>`)
  await page.locator('input').focus()
  const items = await page.evaluate(inspectControls, {
    ...sourceIndex(),
    targets: { 'glyph-text': 'time', feedback: 'p', tooltip: '[role=tooltip]' },
  })
  const clock = items.find((i) => i.sample === 'glyph-text')
  assert.ok(clock.checks >= 2)
  assert.deepEqual(clock.owners, ['src/components/ui/glyph-text.tsx'])
  assert.equal(items.filter((i) => i.sample).length, 1)
  const field = items.find((i) => i.focus)
  assert.ok(field.findings.some((f) => f.rule === 'focus.border.Top'))
  assert.ok(field.findings.some((f) => f.rule === 'focus.outline'))
  assert.ok(field.findings.some((f) => f.rule === 'focus.shadow'))
  assert.equal(field.focus.offset, '2px')
  assert.ok(field.focus.shadow.includes('1px'))
  assert.ok(field.focus.border.includes('1px solid'))
  await page.addStyleTag({ content: 'input { --field-focus: orange }' })
  const scoped = await page.evaluate(inspectControls, sourceIndex())
  assert.ok(!scoped.find(i => i.focus).findings.some(f => f.rule.startsWith('focus.border')))
})

test('mobile sizing compares matching controls across screens without flagging content or variants', async t => {
  const page = await testPage(t, { viewport: { width: 390, height: 844 }, hasTouch: true })
  const index = sourceIndex()
  async function screen(state, html) {
    await page.setContent(`<style>
      button, .shiba-aqua-key { display: block; box-sizing: border-box; font: 14px/20px sans-serif }
      .shiba-aqua-key, .shiba-icon-button { height: 44px }
    </style>${html}`)
    return { profile: 'iphone', state, prefix: '/tmp/' + state, items: await page.evaluate(inspectControls, index) }
  }
  const button = (label, style = '', size = 'toolbar') =>
    `<button data-slot="button"><span class="shiba-aqua-key" data-size="${size}" style="${style}">${label}</span></button>`
  const rooms = await screen('rooms', button('Join'))
  const chat = await screen('chat', button('Start screening'))
  const wrapped = await screen('friends', button('Find friends by username or friend number', 'width:90px;height:auto'))
  const compact = await screen('settings', button('Save', 'height:28px;font-size:12px', 'compact'))
  assert.notEqual(rooms.items[0].box.width, chat.items[0].box.width)
  assert.ok(wrapped.items[0].box.height > chat.items[0].box.height)
  const fixture = await screen('sample', button('Demo', 'height:60px'))
  const clean = compareMobileSizes([rooms, chat, wrapped, compact, { ...fixture, fixture: true }])
  assert.deepEqual(clean.mismatches, [])
  assert.ok(clean.variants.length > 0)

  const shorter = await screen('chat', button('Start screening', 'height:36px'))
  const broken = compareMobileSizes([rooms, shorter])
  assert.deepEqual(broken.mismatches.map(issue => issue.metric), ['height'])
  assert.deepEqual(Object.fromEntries(broken.mismatches[0].samples.map(s => [s.state, s.value])), { rooms: 44, chat: 36 })
  for (const sample of broken.mismatches[0].samples) {
    assert.ok(sample.selector)
    assert.equal(sample.screenshot, '/tmp/' + sample.state + '.png')
  }

  const icon = width =>
    `<button class="shiba-icon-button" data-slot="button" data-size="video"
      aria-label="Find friends" style="width:${width}px"><svg width="16" height="16"></svg></button>`
  const icons = compareMobileSizes([await screen('friends', icon(44)), await screen('chat', icon(36))])
  assert.deepEqual(icons.mismatches.map(issue => issue.metric), ['width'])

  const mixed = await screen('chat', button('Start screening', 'height:36px') + button('Invite'))
  const ambiguous = compareMobileSizes([rooms, mixed])
  assert.deepEqual(ambiguous.mismatches, [])
  assert.ok(ambiguous.review.some(issue => issue.metric === 'height'))
})

test('mobile navigation typography requires every label across rails regardless of size variant', () => {
  const rail = (state, variant, labels, component = 'tabs-tab') => ({
    profile: 'iphone', mobile: true, state, prefix: '/tmp/' + state,
    items: labels.map(label => ({
      sizing: { component, variant, label, selector: '#' + label, metrics: { fontSize: 15, lineHeight: 18, fontWeight: 500 } },
    })),
  })
  const lounge = rail('lounge', 'tools', ['New Chat', 'Friends', 'Rooms', 'Invites'], 'LoungeTool')
  const settings = rail('settings', 'screen', ['Appearance', 'Account', 'About', 'System'])
  const frames = [lounge, settings]
  const clean = compareMobileSizes(frames)
  const checks = clean.comparisons.filter(c => c.component === 'MobileNavigation')
  assert.equal(checks.length, 6)
  assert.ok(checks.every(c => c.samples.length === 4))
  assert.deepEqual(clean.mismatches, [])
  for (const metric of ['fontSize', 'lineHeight', 'fontWeight']) {
    const changed = structuredClone(frames)
    changed[1].items[2].sizing.metrics[metric] += 1
    const failure = compareMobileSizes(changed).mismatches.find(m => m.component === 'MobileNavigation')
    assert.equal(failure.metric, metric)
    assert.equal(failure.samples.find(s => s.label === 'About').state, 'settings')
  }
  lounge.items.pop()
  const missing = compareMobileSizes([...frames, { ...rail('lounge', 'tools', ['Invites'], 'LoungeTool'), fixture: true }])
  assert.deepEqual(missing.gaps.filter(g => g.required).map(g => g.label), ['Invites'])
  assert.equal(compareMobileSizes([settings]).gaps.filter(g => g.required).length, 4)
  assert.ok(!compareMobileSizes([{ ...lounge, profile: 'desktop', mobile: false }]).gaps.some(g => g.required))
})
