import { parse } from '@babel/parser'
import { Scanner } from '@tailwindcss/oxide'
import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss, { type ChildNode, type Root } from 'postcss'
import selectorParser from 'postcss-selector-parser'
import type { Plugin } from 'vite'

const entry = '/src/styles.css'
const desktopEntry = entry + '?desktop'
const sharedSources = [
  'routes/**/*',
  'features/auth/**/*',
  'features/welcome/**/*.tsx',
  'features/desktop/{action-bar-frame,brand-mark,screw,signal-buttons}.tsx',
  'components/ui/{analog-button,analog-slider,brand-mark,button,feedback,glyph-screen,glyph-text,ticket-button}.tsx',
]

export const styleSources: Plugin = {
  name: 'shiba:style-sources',
  apply: 'build',
  enforce: 'pre',
  transform(source, id) {
    if (id.endsWith('/src/features/lounge/live-application.tsx')) {
      return "import '../../styles.css?desktop'\n" + source
    }
    if (!id.endsWith(entry) && !id.endsWith(desktopEntry)) return
    const css = source.replace('@import "tailwindcss";', '@import "tailwindcss" source("./");')
    if (css === source) throw new Error('Expected Tailwind import in src/styles.css')
    return css
  },
}

function utilityGroup(node: ChildNode, shared: Set<string>, named: Set<string>): 'shared' | 'desktop' | 'variant' | 'basic' {
  if (node.type === 'atrule' && node.nodes) {
    const groups = node.nodes.map(child => utilityGroup(child, shared, named))
    if (groups.includes('shared')) return 'shared'
    return groups.includes('variant') ? 'variant' : 'desktop'
  }
  if (node.type !== 'rule') return 'shared'
  const names: string[] = []
  selectorParser().astSync(node.selector).walkClasses(c => { names.push(c.value) })
  // A shared descendant inside a desktop utility still belongs to that utility.
  if (named.has(names[0]) && !shared.has(names[0])) return 'desktop'
  if (names.some(name => shared.has(name))) return 'shared'
  if (names.some(name => name.includes('[') || name.includes(':'))) return 'variant'
  if (names.some(name => named.has(name))) return 'desktop'
  return 'basic'
}

function sdkParts(base: string) {
  const parts = new Set(['window', 'visually-hidden'])
  for (const file of globSync('components/ui/**/*.tsx', { cwd: base })) {
    const source = readFileSync(resolve(base, file), 'utf8')
    if (!source.includes('@ui-sdk/react/')) continue
    const { program } = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
    for (const node of program.body) {
      if (node.type !== 'ImportDeclaration' && node.type !== 'ExportNamedDeclaration' && node.type !== 'ExportAllDeclaration') continue
      if (node.source && node.source.value.startsWith('@ui-sdk/react/')) parts.add(node.source.value.split('/')[2])
    }
  }
  return [...parts]
}

function unusedSlot(selector: string, parts: string[]) {
  return selectorParser().astSync(selector).nodes.every(branch => branch.nodes.some(node => {
    if (node.type !== 'attribute' || node.attribute !== 'data-slot' || node.operator !== '=' || !node.value) return false
    const slot = node.value
    return !parts.some(part => slot === part || slot.startsWith(part + '-'))
  }))
}

function loungeStyles(node: ChildNode) {
  if (node.type === 'atrule' && node.name === 'supports' && node.nodes) return node.nodes.every(loungeStyles)
  if (node.type !== 'rule') return false
  if (node.selector.startsWith('[data-lounge-theme')) return true
  return node.selector === ':where(:root)' && node.nodes.every(child =>
    child.type === 'decl' && child.prop.startsWith('--lounge-'))
}

function partitionUtilities(sheet: Root, desktop: boolean, shared: Set<string>, named: Set<string>) {
  const common: string[] = []
  sheet.walkAtRules('layer', layer => {
    if (layer.params !== 'utilities' || !layer.nodes) return
    const basic: ChildNode[] = []
    for (const child of [...layer.nodes]) {
      const group = utilityGroup(child, shared, named)
      if (group === 'shared') common.push(child.toString())
      const needed = desktop ? group !== 'shared' : group === 'shared'
      if (!needed) child.remove()
      else if (group === 'basic') basic.push(child.remove())
      else if (group === 'variant') layer.append(child)
    }
    layer.prepend(...basic)
  })
  return common.join('')
}

function variableLayer(node: ChildNode) {
  return node.type === 'atrule' && node.name === 'layer' &&
    (node.params === 'properties' || node.params === 'tokens.materials')
}

function sharedVariables(sheet: Root, utilities: string) {
  const variables = new Map<string, string>()
  let common = utilities
  for (const node of sheet.nodes) {
    if (node.type === 'atrule' && variableLayer(node)) {
      node.walkDecls(decl => {
        variables.set(decl.prop, (variables.get(decl.prop) || '') + ' ' + decl.value)
      })
    } else if (node.type === 'atrule' && node.name === 'property') {
      if (!variables.has(node.params)) variables.set(node.params, '')
    } else if (!loungeStyles(node) && !(node.type === 'atrule' && node.params === 'utilities')) {
      common += node.toString()
    }
  }
  const used = new Set<string>()
  let previous
  do {
    previous = used.size
    for (const [name, value] of variables) {
      if (used.has(name) || !common.includes(name)) continue
      used.add(name)
      common += ' ' + value
    }
  } while (used.size !== previous)
  return used
}

export const routeStyles: Plugin = {
  name: 'shiba:route-styles',
  apply: 'build',
  enforce: 'pre',
  transform(css, id) {
    const desktop = id.endsWith(desktopEntry)
    if (!desktop && !id.endsWith(entry)) return
    const base = resolve('src')
    const parts = desktop ? sdkParts(base) : []
    const sources = sharedSources.map(pattern => ({ base, pattern, negated: false }))
    const shared = new Set(new Scanner({ sources }).scan())
    const named = new Set<string>()
    postcss.parse(readFileSync(resolve('src/styles.css'), 'utf8')).walkAtRules('utility', rule => {
      named.add(rule.params)
    })

    const sheet = postcss.parse(css)
    const output = postcss.root()
    const animations: ChildNode[] = []
    const utilities = partitionUtilities(sheet, desktop, shared, named)
    const common = sharedVariables(sheet, utilities)
    for (const node of [...sheet.nodes]) {
      if (node.type === 'atrule' && variableLayer(node)) {
        node.walkDecls(decl => {
          if (common.has(decl.prop) === desktop) decl.remove()
        })
        output.append(node)
      } else if (node.type === 'atrule' && node.name === 'property') {
        if (common.has(node.params) !== desktop) output.append(node)
      } else if (loungeStyles(node)) {
        if (desktop) output.append(node)
      } else if (node.type === 'atrule' && node.name === 'layer' && node.params === 'utilities') {
        output.append(node)
      } else if (node.type === 'atrule' && node.name === 'layer' && node.params === 'components') {
        node.walkRules(rule => {
          const desktopControl = rule.selector.includes('[data-slot=') && !rule.selector.includes('[data-slot=button]')
          if (desktopControl !== desktop || desktopControl && unusedSlot(rule.selector, parts)) rule.remove()
        })
        output.append(node)
      } else if (node.type === 'atrule' && node.name === 'font-face' && node.toString().includes('Shiba Matrix')) {
        if (desktop) output.append(node)
      } else if (node.type === 'atrule' && node.name === 'keyframes') {
        if (desktop) animations.push(node)
      } else if (!desktop) output.append(node)
    }
    output.append(...animations)
    return output.toString()
  },
}
