import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

test('only the global stylesheet is allowed, including in Storybook', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'shiba-styles-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const lint = () => spawnSync(process.execPath, [resolve('scripts/lint.mjs')], { cwd, encoding: 'utf8' })
  for (const dir of ['src/ui', 'stories', 'dist', 'node_modules/library']) {
    mkdirSync(join(cwd, dir), { recursive: true })
  }
  for (const file of ['src/styles.css', 'dist/generated.css', 'node_modules/library/web.css']) {
    writeFileSync(join(cwd, file), '')
  }
  const clean = lint()
  assert.equal(clean.status, 0, clean.stderr)
  const forbidden = ['src/ui/button.module.css', 'stories/styles.CSS', 'theme.css']
  for (const file of forbidden) writeFileSync(join(cwd, file), '')
  const result = lint()
  assert.equal(result.status, 1)
  for (const file of forbidden) assert.ok(result.stderr.includes(file + ':1 Use Tailwind utilities'))
})
