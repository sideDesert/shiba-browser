import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { assertCleanBuild, inspectControls, scanFrame, sourceIndex } from '../../scripts/component-audit.mjs'

test('discovers instances without a page-specific selector and catches actual painted offsets', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const dir = await mkdtemp(tmpdir() + '/shiba-components-')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 480, height: 240 } })
  const index = sourceIndex()
  await page.setContent(`<style>
    .shiba-image-choice {display:block; width:120px; padding:3px; border:1px solid; border-radius:6px}
    .shiba-image-choice span {display:block;height:20px;background:black;border-radius:2px}
    .shiba-icon-button {width:44px;height:44px;padding:0;display:grid;place-items:center;border:8px solid transparent;background-clip:padding-box}
    svg {display:block}
  </style>
  <div class="shiba-image-choice"><span></span></div>
  <div class="shiba-image-choice" style="display:none"><span></span></div>
  <button class="shiba-button shiba-icon-button"><svg width="20" height="20"><rect x="5" y="5" width="10" height="10"/></svg></button>`)
  const clean = await scanFrame(page, index, dir + '/clean')
  assert.equal(clean.items.length, 2)
  assert.deepEqual(
    clean.items.flatMap((i) => i.findings),
    [],
  )
  await page.addStyleTag({
    content: '.shiba-image-choice span {border-radius:4px} svg rect {transform:translateX(3px)}',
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
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.setContent(`<style>button{height:36px;width:80px;border:1px solid black;border-radius:6px}</style>
 <button class="shiba-button">A</button><button class="shiba-button" style="border-radius:2px">B</button>
 <button class="shiba-button" style="position:absolute;left:-300px">Offscreen</button>
 <button class="shiba-button" style="position:absolute;top:100px;left:0">Covered</button>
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
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.setContent(`<style>
    :root {--field-focus:blue}
    input:focus {border:1px solid orange;outline:2px solid orange;outline-offset:2px;box-shadow:0 0 0 1px orange}
    </style>
    <time>09:00</time><p hidden role="status">Hidden</p><input data-shiba-field>`)
  await page.locator('input').focus()
  const items = await page.evaluate(inspectControls, {
    ...sourceIndex(),
    targets: { clock: 'time', feedback: 'p', tooltip: '[role=tooltip]' },
  })
  const clock = items.find((i) => i.sample === 'clock')
  assert.ok(clock.checks >= 2)
  assert.deepEqual(clock.owners, ['src/components/ui/clock.tsx'])
  assert.equal(items.filter((i) => i.sample).length, 1)
  const field = items.find((i) => i.focus)
  assert.ok(field.findings.some((f) => f.rule === 'focus.border.Top'))
  assert.ok(field.findings.some((f) => f.rule === 'focus.outline'))
  assert.ok(field.findings.some((f) => f.rule === 'focus.shadow'))
  assert.equal(field.focus.offset, '2px')
  assert.ok(field.focus.shadow.includes('1px'))
  assert.ok(field.focus.border.includes('1px solid'))
})
