import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveTokens } from '../../scripts/token-values.mjs'

const motion = { name: '--duration-test', group: 'motion' }
const surface = { name: '--surface', group: 'semantic' }

test('a transition token cannot animate later measurements or leak into another theme', async () => {
  const css = ':root { --duration-test: 1s; --surface: light-dark(#fff, #222); --second: #ddd; }'
  const result = await resolveTokens(css, '', [motion, surface, { ...surface, name: '--second' }])
  assert.deepEqual(result['--surface'], { light: 'rgb(255, 255, 255)', dark: 'rgb(34, 34, 34)' })
  assert.equal(result['--second'].dark, 'rgb(221, 221, 221)')
})

test('a defined but invalid computed color fails the registry', async () => {
  await assert.rejects(resolveTokens(':root { --ink:#abc; --surface:var(--ink)c9; }', '', [surface]), (e) =>
    e.message.includes('invalid for color'),
  )
})
