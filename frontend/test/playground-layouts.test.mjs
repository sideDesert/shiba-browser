import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import postcss from 'postcss'
import server from '../dist/server/server.js'

test('sign-in entry scripts exclude desktop and playground implementations', async () => {
  const response = await server.fetch(new Request('http://shiba.test/login'))
  assert.equal(response.status, 200)
  const html = await response.text()
  const scripts = html.split('"').filter(value => value.startsWith('/assets/') && value.endsWith('.js'))
  assert.ok(scripts.length)
  for (const script of new Set(scripts)) {
    const source = await readFile(new URL('../dist/client' + script, import.meta.url), 'utf8')
    assert.equal(source.includes('Start Screening'), false, script)
    assert.equal(source.includes('Component prototypes'), false, script)
    assert.equal(source.includes('Room layouts'), false, script)
  }
})

test('production builds exclude the playground route, modules, styles and assets', async () => {
  const response = await server.fetch(new Request('http://shiba.test/playground?component=desktop'))
  assert.equal(response.status, 404)

  const client = new URL('../dist/client/assets/', import.meta.url)
  const files = await readdir(client, { recursive: true })
  assert.ok(!files.some(file => file.startsWith('catalog-') || file.startsWith('playground-') || file.startsWith('prototypes/')))
  const movies = files.filter(file => file.endsWith('.mp4'))
  const tours = ['friday-night', 'settings', 'radio', 'desert']
  assert.equal(movies.length, tours.length)
  for (const tour of tours) assert.ok(movies.some(file => file.startsWith(tour + '-')))
  for (const file of files.filter(file => file.endsWith('.css'))) {
    const source = await readFile(new URL(file, client), 'utf8')
    assert.ok(!source.includes('proto-picker'))
  }
  for (const file of files.filter(file => file.endsWith('.js'))) {
    const source = await readFile(new URL(file, client), 'utf8')
    assert.ok(!source.includes('fieldnotes.local'), file)
    assert.ok(!source.includes('Found the hillside guide'), file)
  }
})

function utilitySelectors(styles) {
  const selectors = new Set()
  for (const css of styles) {
    postcss.parse(css).walkAtRules('layer', layer => {
      if (layer.params !== 'utilities') return
      layer.walkRules(rule => {
        for (const selector of rule.selectors) selectors.add(selector)
      })
    })
  }
  assert.ok(selectors.size)
  return selectors
}

test('sign-in keeps its controls and desktop CSS excludes shared utilities', async () => {
  const response = await server.fetch(new Request('http://shiba.test/login'))
  const html = await response.text()
  const assets = new URL('../dist/client/assets/', import.meta.url)
  const files = (await readdir(assets)).filter(file => file.endsWith('.css'))
  const initial = []
  const deferred = []
  for (const file of files) {
    const styles = html.includes('/assets/' + file) ? initial : deferred
    const css = await readFile(new URL(file, assets), 'utf8')
    assert.ok(!css.includes('data:font/woff2'), file + ' should load font subsets on demand')
    styles.push(css)
  }
  const shared = utilitySelectors(initial)
  for (const selector of utilitySelectors(deferred)) assert.ok(!shared.has(selector), selector)
  assert.ok(initial.some(css => css.includes('.ticket-button')))
  assert.ok(initial.some(css => css.includes('[data-slot=button]')))
  assert.ok(initial.some(css => css.includes('--login-card-default-shadow:')))
  for (const marker of ['.shiba-screen', '.action-bar-base', '.desktop-brand']) {
    assert.ok(initial.some(css => css.includes(marker)), marker)
  }
  assert.ok([...initial, ...deferred].every(css => !css.includes('.shiba-toast')))
  for (const marker of ['.extended-glyph-screen', '--lounge-sprite:', '--lounge-primary:', '--lounge-text-light:', 'Shiba Matrix']) {
    assert.ok(initial.every(css => !css.includes(marker)), marker)
    assert.ok(deferred.some(css => css.includes(marker)), marker)
  }
})
