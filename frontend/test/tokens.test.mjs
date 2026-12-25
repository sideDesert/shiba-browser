import assert from 'node:assert/strict'
import { test } from 'node:test'
import { audit } from '../scripts/token-audit.mjs'

const reason = 'Shared base for call and room surfaces.'
const guidance = {
  ink: reason,
  label: 'Default label on raised surfaces.',
  note: 'Muted description below a title.',
}
function inspect(primitives, semantic, css, script = '', notes = guidance, distinctions = []) {
  return audit(
    {
      'src/styles.css':
        `@layer tokens.primitives { :root {${primitives}} } @layer tokens.semantic { :root {${semantic}} }`,
      'src/card.css': css,
      'src/card.tsx': script,
    },
    notes,
    '',
    '',
    distinctions,
  )
}

function expectIssues(errors, ...messages) {
  for (const message of messages) assert.ok(errors.some(error => error.includes(message)), message)
}

test('keeps independently justified roles, reports candidates and traces aliases through JSX and CSS', () => {
  const r = inspect(
    '--ink: #222;',
    '--label: var(--ink); --note: var(--ink);',
    '.card { color: var(--label) }',
    'const badge = <span className="text-(--note)" />',
  )
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.review, [['--label', '--note']])
  assert.deepEqual(r.tokens[0].affectedFiles, ['src/card.css', 'src/card.tsx'])
  assert.deepEqual(r.tokens[1].dependencies, ['--ink'])
})

test('unused aliases cannot keep an otherwise dead chain alive', () => {
  const { errors } = inspect('--ink:#123;', '--label:var(--ink); --note:var(--label);', '')
  assert.equal(errors.filter((e) => e.startsWith('Unused')).length, 3)
})

test('duplicate primitive values, names and missing justifications fail', () => {
  const { errors } = inspect('--ink:#abc;--copy:#AABBCC;', '--label:var(--ink);--label:red;', '')
  expectIssues(errors, 'Duplicate primitive', 'Duplicate token', 'Missing token justification', 'Orphan justification')
})

test('undefined references include fallback branches, JSX and token aliases', () => {
  const { errors } = inspect(
    '',
    '--label:var(--missing);',
    '.c{color:var(--label, var(--fallback))}',
    'const c="bg-(--missing-jsx)"',
  )
  for (const name of ['--missing', '--fallback', '--missing-jsx'])
    assert.ok(errors.some((e) => e.endsWith(name)))
})

test('cycles cannot hide behind a valid light value', () => {
  const { errors } = inspect(
    '--ink:#123;',
    '--label:light-dark(var(--ink),var(--note));--note:var(--label);',
    '.c {color:var(--label)}',
  )
  assert.ok(errors.includes('Circular reference --label → --note → --label'))
})

test('rejects raw styles and private palette use in CSS, utilities and inline styles', () => {
  const { errors } = inspect(
    '--palette-ink:#111;',
    '',
    '.c{--local:#f02;color:var(--palette-ink);padding: 4px 0; border-radius:4px}',
    'const c=<div className="text-[12px] bg-[#ABC]" style={{gap:8}} />',
    { 'palette-ink': reason },
  )
  expectIssues(errors, 'Hardcoded --local', 'Hardcoded padding', 'Hardcoded border-radius', 'Private palette',
    'Hardcoded utility', 'Hardcoded color', 'Hardcoded style')
})

test('runtime geometry, framework inputs and token overrides are not new tokens', () => {
  const result = audit(
    {
      'src/card.css':
        '.card { --local:var(--spacing); gap:var(--local); width:var(--size); transform-origin:var(--transform-origin) }',
      'src/card.tsx': "const style={'--size': height}",
    },
    {},
    '@theme { --spacing:0.25rem }',
  )
  assert.deepEqual(result.errors, [])
})

test('global tokens outside the named layers fail', () => {
  const { errors } = audit({ 'src/styles.css': ':root {--ink:#222;}' }, { ink: reason })
  expectIssues(errors, 'Global token belongs')
})

test('arbitrary variants define local variables and track their dependencies', () => {
  const result = inspect('--ink:#123;', '', '', `
    const classes = "[&_.child]:[--local:var(--ink)] [&_.child]:text-(--local)"
  `, { ink: reason })
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.tokens[0].affectedFiles, ['src/card.tsx'])
})

test('checks Tailwind palette shortcuts, project variables and arbitrary declarations', () => {
  const r = audit(
    {
      'src/x.tsx': 'const ui = "hover:bg-red-500 text-(--absent) [padding:8px]"',
      'src/x.css': '.x { color:var(--color-red-500) }',
    },
    {},
    '@theme { --color-red-500:#f00 }',
  )
  expectIssues(r.errors, 'Raw palette utility', 'Undefined --absent', 'Hardcoded utility', 'Use a semantic role')
})

test('unused detection includes actual SDK stylesheet consumers and ignores overrides', () => {
  const r = audit(
    {
      'src/styles.css':
        '@import "@ui-sdk/core/web.css" layer(components); @layer tokens.semantic { :root { --ui-radius:2px; --dead:1px } }',
      'src/x.css': '.x{--dead:var(--ui-radius)}',
    },
    { 'ui-radius': reason, dead: reason },
    '',
    '.sdk {border-radius:var(--ui-radius)}',
  )
  assert.deepEqual(r.errors, ['Unused token --dead'])
  assert.ok(r.tokens[0].affectedFiles.includes('@ui-sdk/core/web.css'))
})

test('classifies typed browser probes separately from color aliases', async () => {
  const { propertyFor } = await import('../scripts/token-values.mjs')
  for (const [group, name, property] of [
    ['motion', '--ease-control', 'transition-timing-function'],
    ['spacing', '--space-2', 'width'],
    ['typography', '--type-body', 'font-size'],
    ['semantic', '--action-primary-fill', 'color'],
    ['primitives', '--radius-full', 'border-radius'],
  ])
    assert.equal(propertyFor({ group, name }), property)
})

test('a role must reference an existing swatch instead of repeating its literal', () => {
  const r = inspect('--palette-ink:#112233;', '--label:#123;', '.x {color:var(--label)}', '', {
    'palette-ink': reason,
    label: reason,
  })
  expectIssues(r.errors, 'reference existing primitive --palette-ink')
})

test('Tailwind scoped overrides are recorded separately from consumers', () => {
  const r = inspect(
    '--ink:#123;',
    '--label:var(--ink);',
    '.x{color:var(--label)}',
    'const x = "[--label:var(--ink)]"',
    { ink: reason, label: reason },
  )
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.tokens[1].overrides, ['src/card.tsx:1'])
})

const distinction = { names: ['--label', '--note'], value: 'var(--ink)', reason }

test('reviewed roles stay quiet while new matches surface even when declared first', () => {
  const result = inspect(
    '--ink:#222;',
    '--fresh:var(--ink); --note:var(--ink); --label:var(--ink);',
    '.card { color:var(--label); background:var(--note); border-color:var(--fresh) }',
    '',
    { ...guidance, fresh: reason },
    [distinction],
  )
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.review, [['--note', '--fresh']])
})

test('stale, repeated and unexplained distinctions fail lint', () => {
  const { errors } = inspect('--ink:#222;', '--label:var(--ink); --note:red;', '', '', guidance, [
    distinction,
    { ...distinction, names: ['--label', '--gone'] },
    { ...distinction, reason: '' },
  ])
  assert.ok(errors.includes('Stale token distinction --note'))
  assert.ok(errors.includes('Stale token distinction --gone'))
  assert.ok(errors.includes('Repeated token distinction --label'))
  assert.ok(errors.some((e) => e.startsWith('Invalid token distinction')))
})

test('review cannot exempt duplicate primitives', () => {
  const { errors } = inspect('--label:#222; --note:#222;', '', '', '', guidance, [
    { ...distinction, value: '#222' },
  ])
  assert.ok(errors.includes('Duplicate primitive --label and --note'))
})

test('tracks Tailwind length hints in JSX and @apply', () => {
  const result = inspect('--ink: 12px;', '--label: var(--ink); --note: var(--ink);',
    '.card { @apply text-(length:--label); }', 'const badge = <span className="text-(length:--note)" />')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.tokens[0].affectedFiles, ['src/card.css', 'src/card.tsx'])
})

test('Solar Linear imports consume the shared icon stroke width', () => {
  const files = { 'src/icons.tsx': "import { HomeIcon } from '@solar-icons/react/linear'" }
  assert.deepEqual(audit(files, {}).errors, ['src/icons.tsx:1 Undefined --solar-stroke-width'])
})
