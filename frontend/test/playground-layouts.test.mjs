import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import server from '../dist/server/server.js'

test('sign-in entry scripts exclude desktop and playground implementations', async () => {
  const response = await server.fetch(new Request('http://shiba.test/login'))
  assert.equal(response.status, 200)
  const html = await response.text()
  const scripts = html.split('"').filter(value => value.startsWith('/assets/') && value.endsWith('.js'))
  assert.ok(scripts.length)
  for (const script of new Set(scripts)) {
    const source = await readFile(new URL('../dist/client' + script, import.meta.url), 'utf8')
    assert.equal(source.includes('Choose a room to watch'), false, script)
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
