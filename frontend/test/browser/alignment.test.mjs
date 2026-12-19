import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { captureAlignment } from '../../scripts/alignment.mjs'

test('search toolbars measure wrapped actions and exclude the nested clear control', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const dir = await mkdtemp(tmpdir() + '/shiba-toolbar-')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const page = await browser.newPage()
  await page.setContent(`
    <style>
      .shiba-toolbar { display:flex; align-items:center }
      .shiba-search, .shiba-segments { height:46px; width:120px }
      button { height:36px }
    </style>
    <div class="shiba-toolbar">
      <div><div class="shiba-search"><button class="shiba-button">Clear</button></div></div>
      <div class="actions">
        <button class="shiba-button">Return</button>
        <div class="shiba-segments"><button class="shiba-button">All</button></div>
      </div>
    </div>`)
  const spec = { root: '.shiba-toolbar', elements: {}, rules: [] }
  const capture = name => captureAlignment(page, spec, dir + '/' + name)
  const broken = await capture('broken')
  assert.deepEqual(broken.checks.map(check => check.delta), [-10, 0])
  await page.addStyleTag({ content: '.actions > button { height:46px }' })
  const fixed = await capture('fixed')
  assert.deepEqual(fixed.checks.map(check => check.pass), [true, true])
  await page.locator('.actions').evaluate(el => { el.hidden = true })
  await assert.rejects(capture('missing'), error => error.message.includes('missing visible actions'))
})
