import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '@babel/parser'
import { elementFactories, primitiveViolation } from '../scripts/primitive-owners.mjs'

function issues(source, file = 'src/features/test.tsx') {
  const result = []
  const { program } = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
  const factories = elementFactories(program)
  function visit(node) {
    if (!node || typeof node !== 'object') return
    const message = primitiveViolation(file, node, factories)
    if (message) result.push(message)
    for (const [key, child] of Object.entries(node)) if (key !== 'loc') visit(child)
  }
  visit(program)
  return result
}

test('raw controls are restricted to the exact owner, including hidden inputs and shared siblings', () => {
  const source = '<><input type="hidden"/><textarea/><button/><select><option /></select><label/><dialog/></>'
  assert.equal(issues(source).length, 7)
  assert.equal(issues(source, 'src/components/ui/photo-input.tsx').length, 7)
  assert.equal(issues(source, 'src/components/ui/input.tsx').length, 5)
  assert.deepEqual(issues('<><Input/><Button/><Select/></>'), [])
  assert.deepEqual(issues("import {Input} from '@ui-sdk/react/input'", 'src/components/ui/input.tsx'), [])
})

test('SDK aliases, reexports, dynamic imports and literal element factories cannot bypass ownership', () => {
  const errors = issues(`
    import { Input as Other } from '@ui-sdk/react/input'
    export * from '@ui-sdk/react/menu'
    export { Dialog } from '@ui-sdk/react/dialog'
    import('@ui-sdk/react/textarea')
    require('@ui-sdk/react/button')
    import { createElement as h } from 'react'
    h('input')
    React.createElement('input')
    document.createElement('textarea')
    jsx('button', {})
  `)
  assert.equal(errors.length, 9)
  assert.ok(errors[0].includes('src/components/ui/input.tsx'))
  assert.ok(errors[1].includes('src/components/ui/menu.tsx'))
})

test('lint rejects a new shared file that tries to own another control', async t => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { spawnSync } = await import('node:child_process')
  const { resolve } = await import('node:path')
  const cwd = await mkdtemp(tmpdir() + '/shiba-primitive-')
  t.after(() => rm(cwd, { recursive: true, force: true }))
  const ui = cwd + '/src/components/ui'
  await mkdir(ui, { recursive: true })
  await writeFile(ui + '/input.tsx', 'export const Input = () => <input />')
  const run = () => spawnSync(process.execPath, [resolve('scripts/lint.mjs'), '--primitives'], { cwd, encoding: 'utf8' })
  assert.equal(run().status, 0)
  await writeFile(ui + '/copy.tsx', 'export const Copy = () => <input type="hidden" />')
  const failed = run()
  assert.equal(failed.status, 1)
  assert.ok(failed.stderr.includes('copy.tsx:1 <input> belongs in src/components/ui/input.tsx'))
})
