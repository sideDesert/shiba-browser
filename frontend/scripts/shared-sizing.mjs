import selectorParser from 'postcss-selector-parser'
import { controlClasses } from './component-source.mjs'

const owner = 'src/components/ui/'
const layoutParts = new Set([
  'Window', 'WindowHeader', 'WindowContent', 'WindowTitlebar', 'SplitPane', 'SectionLayout', 'MessageLog',
  'TabsPanel', 'Dialog', 'PopoverContent', 'Skeleton', 'SkeletonBlock', 'PersonRowsSkeleton',
])
const sizingVars = new Set([
  '--button-size', '--composer-action-size', '--toolbar-control-height', '--action-padding',
  '--segment-item-padding', '--segment-padding', '--segment-border', '--image-choice-height',
  '--image-choice-padding', '--window-content-padding', '--window-titlebar-height', '--splitter-width',
])
const dimensions = ['width', 'height', 'block-size', 'inline-size']
const lengths = new Set(dimensions.flatMap(name => [name, 'min-' + name, 'max-' + name]))
const typography = new Set(['font-size', 'line-height', 'font', 'letter-spacing'])
const slots = new Set(['button', 'input', 'textarea', 'select', 'checkbox', 'tabs-tab', 'tabs-list',
  'segmented-control', 'segmented-control-item', 'command-input', 'menu-item'])
const tags = new Set(['input', 'textarea', 'button', 'select'])
const utilitySizes = ['size-', 'w-', 'h-', 'min-w-', 'min-h-', 'max-w-', 'max-h-', 'leading-', 'tracking-',
  'p-', 'px-', 'py-', 'ps-', 'pe-', 'pt-', 'pb-', 'pl-', 'pr-']
const typeScale = new Set(['xs', 'sm', 'base', 'lg', 'xl', ...Array.from({length: 8}, (_, i) => (i + 2) + 'xl')])

function layout(prop, value) {
  if (prop.startsWith('min-')) return value === '0' || value === '0px'
  return ['100%', 'auto', 'fit-content', 'max-content', 'min-content'].includes(value)
}

function sizing(prop, value) {
  if (lengths.has(prop)) return !layout(prop, value)
  return typography.has(prop) || prop === 'padding' || prop.startsWith('padding-') || sizingVars.has(prop)
}

function sizeUtility(token) {
  let name = token.includes(']:') ? token.slice(token.lastIndexOf(']:') + 2) : token
  const bracket = name.indexOf('[')
  const prefix = bracket < 0 ? name : name.slice(0, bracket)
  name = name.slice(prefix.lastIndexOf(':') + 1).split('!').join('')
  if (name.startsWith('[')) {
    const [prop, value] = name.slice(1, -1).split(':')
    return sizing(prop, value)
  }
  if (name.startsWith('text-')) {
    const value = name.slice(5).split('/')[0]
    return typeScale.has(value) || value.includes('--text-') || value.includes('length:') ||
      ['px]', 'em]', '%]', 'vw]', 'vh]', 'pt]'].some(unit => value.endsWith(unit)) ||
      ['[clamp(', '[calc(', '[min(', '[max('].some(start => value.startsWith(start))
  }
  const key = utilitySizes.find(start => name.startsWith(start))
  if (!key) return false
  const value = name.slice(key.length)
  if (key.startsWith('min-')) return value !== '0'
  if (key.startsWith('p') || key === 'leading-' || key === 'tracking-') return true
  return !['full', 'auto', 'fit', 'min', 'max', '[100%]'].includes(value)
}

function matches(selector, classes, parent) {
  for (const node of selector.nodes.slice().reverse()) {
    if (node.type === 'combinator' || node.type === 'pseudo' && node.value.startsWith('::')) break
    if (node.type === 'nesting' && parent) return true
    if (node.type === 'tag' && tags.has(node.value)) return true
    if (node.type === 'class' && classes.has(node.value)) return true
    if (node.type === 'attribute' && (node.attribute === 'data-shiba-field' ||
      (node.attribute === 'data-slot' && slots.has(node.value)))) return true
    if (node.type === 'pseudo' && [':is', ':where'].includes(node.value) &&
      node.nodes.some(branch => matches(branch, classes, parent))) return true
  }
  return false
}

function strings(node, emit) {
  if (!node) return
  if (node.type === 'StringLiteral') emit(node.value)
  if (node.type === 'TemplateLiteral') {
    for (const part of node.quasis) emit(part.value.raw)
    for (const part of node.expressions) strings(part, emit)
  }
  if (node.type === 'ConditionalExpression') {
    strings(node.consequent, emit)
    strings(node.alternate, emit)
  }
  if (node.type === 'LogicalExpression' || node.type === 'BinaryExpression') {
    strings(node.left, emit)
    strings(node.right, emit)
  }
  if (node.type === 'CallExpression' || node.type === 'ArrayExpression') {
    for (const part of node.arguments || node.elements) strings(part, emit)
  }
}

function kebab(name) {
  return [...name].map(c => c.toLowerCase() === c ? c : '-' + c.toLowerCase()).join('')
}

export function sizingGuard() {
  const classes = new Set(['shiba-button', 'shiba-icon-button', 'shiba-field', 'shiba-search', 'shiba-segments',
    'shiba-input-action', 'shiba-person-name', 'shiba-avatar', 'settings-nav', 'ticket-button'])
  const sheets = []
  const descendants = []
  function script(file, source, program, report) {
    if (file.startsWith(owner)) {
      for (const name of controlClasses(source)) {
        if (name.startsWith('shiba-') || name === 'room-chat-send') classes.add(name)
      }
      return
    }
    const controls = new Set()
    const bindings = new Map()
    for (const entry of program.body) {
      if (entry.type === 'ImportDeclaration' && entry.source.value.includes('components/ui/')) {
        for (const spec of entry.specifiers) {
          if (!spec.imported || !layoutParts.has(spec.imported.name)) controls.add(spec.local.name)
        }
      }
    }
    function resolve(node, seen = new Set()) {
      if (seen.has(node)) return
      seen.add(node)
      if (!node) return
      if (['JSXExpressionContainer', 'TSAsExpression', 'TSSatisfiesExpression'].includes(node.type)) return resolve(node.expression, seen)
      if (node.type === 'Identifier' && bindings.has(node.name)) return resolve(bindings.get(node.name), seen)
      return node
    }
    function* properties(node, seen = new Set()) {
      if (!node || seen.has(node)) return
      seen.add(node)
      if (node.type === 'ConditionalExpression') {
        yield* properties(resolve(node.consequent), seen)
        yield* properties(resolve(node.alternate), seen)
      }
      for (const prop of node.properties || node.attributes || []) {
        if (prop.argument) yield* properties(resolve(prop.argument), seen)
        else if (prop.type !== 'ObjectMethod') yield prop
      }
    }
    function visit(node) {
      if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') bindings.set(node.id.name, node.init)
      if (node.type !== 'JSXOpeningElement') return
      const name = node.name
      const tag = name.name || name.property && name.property.name
      const shared = controls.has(tag) || (name.object && controls.has(name.object.name))
      for (const attr of properties(node)) {
        const key = attr.name || attr.key
        const field = key.name || key.value
        const value = resolve(attr.value)
        if (!value) continue
        const line = attr.loc.start.line
        if (shared && (field === 'width' || field === 'height' ||
          (field === 'size' && (value.type === 'NumericLiteral' ||
            value.type === 'StringLiteral' && parseFloat(value.value) >= 0)))) report(line, tag + ' prop ' + field)
        if (field === 'style') {
          for (const property of properties(value)) {
            if (!property.key || typeof (property.key.name || property.key.value) !== 'string') continue
            const prop = kebab(property.key.name || property.key.value)
            if ((shared || sizingVars.has(prop)) && sizing(prop, String(property.value.value)))
              report(line, tag + ' inline ' + prop)
          }
        }
        if (field === 'className') strings(value, literal => {
          for (const token of literal.split('\n').join(' ').split('\t').join(' ').split(' ').filter(Boolean)) {
            const descendant = token.includes('[&')
            const override = sizeUtility(token)
            if (descendant) {
              if (!override || !token.includes(']:')) continue
              const target = token.slice(token.indexOf('[&') + 1, token.lastIndexOf(']:')).split('_').join(' ')
              descendants.push({ target, tag, token, line, report, shared })
              continue
            }
            if ((shared || token.includes('[--')) && override)
              report(line, tag + ' utility ' + token)
            if (shared && !token.includes(':') && !token.includes('[') && !override && !token.startsWith('text-')) classes.add(token)
          }
        })
      }
    }
    return visit
  }
  function stylesheet(file, css, report) {
    if (!file.startsWith(owner)) sheets.push({ css, report })
  }
  function finish() {
    const parser = selectorParser()
    for (const { target, tag, token, line, report, shared } of descendants) {
      if (parser.astSync(target).nodes.some(s => matches(s, classes, shared))) report(line, tag + ' utility ' + token)
    }
    for (const { css, report } of sheets) {
      const targets = new Map()
      css.walkRules(rule => {
        let parent = rule.parent
        while (parent && parent.type !== 'rule') parent = parent.parent
        targets.set(rule, parser.astSync(rule.selector).nodes.some(s => matches(s, classes, targets.get(parent))))
      })
      css.walkDecls(d => {
        if (!sizing(d.prop, d.value)) return
        let rule = d.parent
        while (rule && rule.type !== 'rule') rule = rule.parent
        if (rule && rule.selector !== ':root' && (targets.get(rule) || sizingVars.has(d.prop))) report(d.source.start.line, rule.selector + ' ' + d.prop)
      })
    }
  }
  return { script, stylesheet, finish }
}
