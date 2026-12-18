import test from 'node:test'
import assert from 'node:assert/strict'
import { parse } from '@babel/parser'
import postcss from 'postcss'
import { sizingGuard } from '../scripts/shared-sizing.mjs'

function scan(jsx, css = '', dir = 'src/features/example') {
  const sizes = sizingGuard()
  const found = []
  const report = (line, detail) => found.push(detail)
  sizes.stylesheet(dir + '/example.css', postcss.parse(css), report)
  const source = `
    import { Button as Action } from '../../components/ui/button'
    import { SearchField } from '../../components/ui/search-field'
    import { TabsPanel } from '../../components/ui/tabs'
    ${jsx}
  `
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
  const check = sizes.script(dir + '/example.tsx', source, ast.program, report)
  function visit(node) {
    if (!node || typeof node !== 'object') return
    if (check) check(node)
    for (const child of Object.values(node)) visit(child)
  }
  visit(ast.program)
  sizes.finish()
  return found
}

test('primitive sizing follows imports, local classes, slots and nested selectors', () => {
  const found = scan('<Action className="invite" />', `
    .dialog { .invite { min-height: 38px } }
    .shiba-button { &:focus { padding-inline: 4px } }
    .pane > :is([data-slot="input"], .shiba-search) { font-size: 10px }
    .bar { --button-size: 36px }
  `)
  assert.deepEqual(found.map(f => f.split(' ').at(-1)), ['min-height', 'padding-inline', 'font-size', '--button-size'])
})

test('sizing guard detects responsive utilities, inline declarations, aliases and static spreads', () => {
  const found = scan(`
    const style = { minWidth: 24, fontSize: '1rem', color: 'red' } as const
    const props = { style }
    const view = <>
      <Action {...props} className={wide ? 'sm:px-2' : 'h-[42px]! text-sm'} />
      <div className="[&_button]:min-h-12"><SearchField style={{'--toolbar-control-height':'36px'}} /></div>
    </>
  `)
  assert.deepEqual(found, ['Action inline min-width', 'Action inline font-size', 'Action utility sm:px-2',
    'Action utility h-[42px]!', 'Action utility text-sm', 'SearchField inline --toolbar-control-height',
    'div utility [&_button]:min-h-12'])
})

test('owner sizes, surrounding layout and text colors are unrestricted', () => {
  assert.deepEqual(scan('<Action className="h-9" />', '.shiba-button {height:36px}', 'src/components/ui'), [])
  assert.deepEqual(scan(`
    const view = <TabsPanel className="w-80 p-3">
      <Action size="compact" className="w-full min-w-0 flex-1 mt-1 text-[var(--text)] font-semibold" />
      <SearchField style={{width: '100%', margin: 4}} />
    </TabsPanel>
  `, '.pane {padding:8px}.pane:has(button) {height:1rem}.shiba-button svg {width:14px}'), [])
})

test('named sizes remain valid while caller dimensions and parent selector overrides fail', () => {
  assert.deepEqual(scan(`
    const view = <div className="[&_.late]:w-10">
      <Action className="late" size="touch" />
      <Action size={44} height={44} width="3rem" />
    </div>
  `), ['Action prop size', 'Action prop height', 'Action prop width', 'div utility [&_.late]:w-10'])
})
