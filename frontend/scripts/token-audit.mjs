import { baseUtility } from './tailwind-utility.mjs'
import { parseSource, visitNodes } from './syntax.mjs'
import postcss from 'postcss'

export const directory = 'src/shared/theme/tokens/'
const sdkInputs = new Set(['--available-height', '--transform-origin', '--splitter-width'])
const nameChars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-'

function references(value) {
  const names = new Set()
  let offset = 0
  while ((offset = value.indexOf('(', offset)) !== -1) {
    offset++
    const argument = value.slice(offset).trimStart()
    const rest = argument.startsWith('length:') ? argument.slice('length:'.length) : argument
    if (!rest.startsWith('--')) continue
    let length = 2
    while (length < rest.length && nameChars.includes(rest[length])) length++
    if (length > 2 && (rest.length !== length || !rest.endsWith('-'))) names.add(rest.slice(0, length))
  }
  return [...names]
}

const colorFunctions = ['device-cmyk(', 'rgb(', 'rgba(', 'hsl(', 'hsla(', 'hwb(', 'lab(', 'lch(', 'color(']
const colors = new Set('white black red blue green orange yellow purple gray grey pink rebeccapurple'.split(' '))
const sizes = new Set('text font rounded gap gap-x gap-y p px py ps pe pt pb pl pr duration'.split(' '))
const inlineStyles = new Set(['fontSize', 'fontWeight', 'borderRadius', 'padding', 'gap', 'color', 'backgroundColor'])

function literalColor(value) {
  const lower = value.toLowerCase()
  if (colorFunctions.some(fn => lower.includes(fn))) return true
  for (const part of lower.split('#').slice(1)) {
    let i = 0
    while (i < part.length && '0123456789abcdef'.includes(part[i])) i++
    if ([3, 4, 6, 8].includes(i) && (!part[i] || !nameChars.includes(part[i]))) return true
  }
  return false
}

function dimension(value) {
  return ['px', 'rem', 'em', 'ms'].some(
    (unit) => value.endsWith(unit) && Number(value.slice(0, -unit.length)) > 0,
  )
}

function hardcoded(prop, value) {
  if (literalColor(value)) return true
  if (
    prop.includes('color') ||
    prop.startsWith('background') ||
    prop.startsWith('border') ||
    ['fill', 'stroke', 'outline', 'box-shadow'].includes(prop)
  ) {
    if (value.toLowerCase().split(' ').some(word => colors.has(word))) return true
  }
  if (prop === 'font-weight') return Number(value) > 0
  if (['font-size', 'transition-duration', 'animation-duration'].includes(prop) || prop.endsWith('radius'))
    return dimension(value)
  if (prop === 'gap' || prop.endsWith('-gap') || prop.startsWith('padding'))
    return value.split(' ').some(dimension)
  return (
    prop.startsWith('transition') && (value.includes('cubic-bezier(') || value.split(' ').some(dimension))
  )
}

function inspectUtilities(value, line, consume, define, error, utilities) {
  for (const word of value.split('\n').join(' ').split(' ')) {
    const utility = baseUtility(word)
    consume(word, line, utility.startsWith('[mask:') ? 'mask' : undefined)
    utilities(utility, line)
    const colon = utility.indexOf(':')
    if (utility.startsWith('[') && colon !== -1) {
      const key = utility.slice(1, colon)
      if (key.startsWith('--')) define(key, line)
      if (hardcoded(key, utility.slice(colon + 1, -1).replaceAll('_', ' '))) error(line, 'Hardcoded utility ' + word)
    }
    const start = utility.indexOf('-[')
    if (start < 0) continue
    const key = utility.slice(0, start)
    if (!sizes.has(key)) continue
    const val = utility.slice(start + 2, utility.indexOf(']', start))
    if (dimension(val) || (key === 'font' && Number(val) > 0)) error(line, 'Hardcoded utility ' + word)
  }
}

function script(file, source, consume, define, error, inspect, palette) {
  const ast = parseSource(source, file.endsWith('.ts') ? ['typescript'] : ['jsx', 'typescript'])
  visitNodes(ast.program, node => {
    const line = node.loc && node.loc.start.line
    if (node.type === 'ImportDeclaration' && node.importKind !== 'type' && node.source.value === '@solar-icons/react/linear')
      consume('var(--solar-stroke-width)', line)
    if (file === 'src/shared/theme/theme.tsx' && node.type === 'VariableDeclarator' &&
        node.id.name === 'browserThemeColors' && node.init && node.init.type === 'ObjectExpression') {
      for (const property of node.init.properties) {
        if (property.type !== 'ObjectProperty' || property.value.type !== 'StringLiteral') continue
        const expected = property.key.name === 'light' ? '--palette-porcelain' : '--palette-charcoal'
        if (palette.get(expected) !== property.value.value) error(line, 'Browser theme color diverges from ' + expected)
      }
      return false
    }
    if (node.type === 'StringLiteral' || node.type === 'TemplateElement') {
      const v = node.type === 'StringLiteral' ? node.value : node.value.raw
      if (literalColor(v)) error(line, 'Hardcoded color ' + v.slice(0, 65))
      inspect(v, line)
    }
    if (node.type === 'ObjectProperty') {
      const key = node.key.name || node.key.value
      if (typeof key === 'string' && key.startsWith('--')) define(key, line)
      if (inlineStyles.has(key)) {
        const v = node.value.value
        const raw = typeof v === 'string' && (dimension(v) || hardcoded(key === 'backgroundColor' ? 'background' : key, v))
        if (raw || (typeof v === 'number' && v > 0)) error(line, 'Hardcoded style ' + key)
      }
    }
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.arguments.length) {
      const key = node.arguments[0].value
      if (typeof key === 'string' && key.startsWith('--')) {
        if (node.callee.property.name === 'setProperty') define(key, line)
        if (node.callee.property.name === 'getPropertyValue') consume('var(' + key + ')', line)
      }
    }
  })
}

function normalize(value) {
  let result = value.split(' ').join('').split('\n').join('')
  if (result.startsWith('#')) {
    result = result.toLowerCase()
    if ([4, 5].includes(result.length)) result = '#' + Array.from(result.slice(1), (c) => c + c).join('')
    if (result.length === 9 && result.endsWith('ff')) result = result.slice(0, 7)
  }
  return result
}

export function tokenLayers(styles) {
  const sheet = typeof styles === 'string' ? postcss.parse(styles) : styles
  return sheet.nodes.filter(node =>
    node.name === 'layer' && node.params.startsWith('tokens.') && node.nodes)
}

function categoryOf(t) {
  if (t.name.startsWith('--radius-')) return 'radius'
  return ['spacing', 'motion', 'typography'].find((k) => t.group === k) || 'color'
}

export function audit(files, guidance, framework = '', sdk = '', distinctions = []) {
  const errors = [],
    review = [],
    tokens = new Map(),
    locals = new Set(sdkInputs),
    uses = []
  const defaults = new Set()
  postcss.parse(framework).walkDecls((d) => defaults.add(d.prop))
  const styles = files['src/styles.css'] || ''
  const imports = new Set()
  const sheet = postcss.parse(styles, { from: 'src/styles.css' })
  sheet.walkAtRules('import', (rule) => imports.add(rule.params.split(rule.params[0])[1]))
  const palette = new Map()
  for (const layer of tokenLayers(sheet)) {
    if (layer.params === 'tokens.primitives') layer.walkDecls(d => palette.set(d.prop, d.value))
  }
  for (const [file, source] of Object.entries(files)) {
    if (file.startsWith('stories/')) {
      source.split('\n').forEach((line, index) => {
        for (const name of references(line)) {
          if (guidance[name.slice(2)]) uses.push({ name, file, line: index + 1, story: true })
        }
      })
      continue
    }
    const error = (line, message) => errors.push(file + ':' + line + ' ' + message)
    const define = (name, line) => {
      locals.add(name)
      uses.push({ name, file, line, override: true })
    }
    const consume = (value, line, property) => {
      for (const name of references(value)) {
        if (name.startsWith('--color-') && defaults.has(name) && property !== 'mask')
          error(line, 'Use a semantic role instead of ' + name)
        uses.push({ name, file, line })
      }
    }
    const utilities = (word, line) => {
      if (word.startsWith('rounded-') && !word.includes('(') && !word.includes('[')) {
        const key = '--radius-' + word.slice(8)
        if (styles) uses.push({ name: key, file, line, utility: true })
      }
      const parts = word.split('-')
      if (['bg', 'text', 'ring', 'border', 'fill', 'stroke', 'outline'].includes(parts[0])) {
        const key = '--color-' + parts.slice(1).join('-').split('/')[0]
        if (defaults.has(key)) error(line, 'Raw palette utility ' + word)
      }
    }
    const inspect = (value, line) => inspectUtilities(value, line, consume, define, error, utilities)
    if (!file.endsWith('.css')) {
      script(file, source, consume, define, error, inspect, palette)
      continue
    }
    const stylesheet = file === 'src/styles.css' ? sheet : postcss.parse(source, { from: file })
    stylesheet.walkAtRules('apply', rule => inspect(rule.params, rule.source.start.line))
    stylesheet.walkDecls((d) => {
      const { prop: name, value } = d
      const line = d.source.start.line
      const layer = d.parent.parent
      const group = file === 'src/styles.css' && layer.name === 'layer' && layer.params.startsWith('tokens.')
        ? layer.params.slice(7)
        : undefined
      if (group) {
        if (!name.startsWith('--') || !(d.parent.selector === ':root' || d.parent.name === 'theme'))
          return error(line, 'Expected a root token')
        if (!value.trim()) error(line, 'Empty token ' + name)
        if (tokens.has(name)) error(line, 'Duplicate token ' + name)
        const purpose = guidance[name.slice(2)]
        if (typeof purpose !== 'string' || purpose.trim().length < 15)
          error(line, 'Missing token justification for ' + name)
        tokens.set(name, {
          name,
          file,
          line,
          group,
          purpose,
          value,
          dependencies: references(value),
          consumers: [],
          overrides: [],
          affectedFiles: new Set(),
          dependents: [],
        })
      } else {
        if (name.startsWith('--')) {
          if (
            (d.parent.selector === ':root' && name !== '--window-titlebar-height') ||
            (d.parent.name === 'theme' &&
              !(file === 'src/styles.css' && d.parent.params === 'inline' && value.startsWith('var(')))
          )
            error(line, 'Global token belongs in a tokens layer in src/styles.css: ' + name)
          define(name, line)
        }
        if (hardcoded(name, value)) error(line, 'Hardcoded ' + name + ' ' + value)
        consume(value, line, name)
      }
    })
  }
  for (const name of Object.keys(guidance))
    if (!tokens.has('--' + name)) errors.push('Orphan justification ' + name)
  const reviewed = new Map()
  for (const { names, value, reason } of distinctions) {
    if (
      !Array.isArray(names) ||
      names.length < 2 ||
      typeof value !== 'string' ||
      !value.trim() ||
      typeof reason !== 'string' ||
      !reason.trim()
    ) {
      errors.push('Invalid token distinction, expected names, value and reason')
      continue
    }
    let category
    for (const name of names) {
      const token = tokens.get(name)
      if (reviewed.has(name)) errors.push('Repeated token distinction ' + name)
      if (
        !token ||
        normalize(token.value) !== normalize(value) ||
        (category && category !== categoryOf(token))
      )
        errors.push('Stale token distinction ' + name)
      if (token) category = categoryOf(token)
      reviewed.set(name, names)
    }
  }
  const values = new Map()
  for (const t of [...tokens.values()].sort(
    (a, b) =>
      Number(b.group === 'primitives') - Number(a.group === 'primitives') ||
      Number(b.name.startsWith('--space-')) - Number(a.name.startsWith('--space-')) ||
      Number(reviewed.has(b.name)) - Number(reviewed.has(a.name)),
  )) {
    const key = categoryOf(t) + ':' + normalize(t.value)
    const previous = values.get(key)
    if (previous) {
      const primitive =
        (t.group === 'primitives' && previous.group === 'primitives') ||
        (t.name.startsWith('--space-') && previous.name.startsWith('--space-'))
      if (primitive) errors.push('Duplicate primitive ' + previous.name + ' and ' + t.name)
      else if (previous.name.startsWith('--palette-') && t.value.startsWith('#'))
        errors.push(t.name + ' must reference existing primitive ' + previous.name)
      else if (!reviewed.has(t.name) || reviewed.get(previous.name) !== reviewed.get(t.name))
        review.push([previous.name, t.name])
    } else values.set(key, t)
    for (const dep of t.dependencies)
      if (!tokens.has(dep) && !defaults.has(dep)) errors.push(t.name + ' references undefined ' + dep)
  }
  const done = new Set()
  function visit(name, path) {
    if (!tokens.has(name) || done.has(name)) return
    if (path.includes(name)) return errors.push('Circular reference ' + [...path, name].join(' → '))
    for (const dep of tokens.get(name).dependencies) visit(dep, [...path, name])
    done.add(name)
  }
  for (const name of tokens.keys()) visit(name, [])
  function mark(token, file) {
    if (!token || token.affectedFiles.has(file)) return
    token.affectedFiles.add(file)
    for (const dep of token.dependencies) mark(tokens.get(dep), file)
  }
  if (imports.has('@ui-sdk/core/web.css')) {
    postcss.parse(sdk).walkDecls((d) => {
      for (const name of references(d.value))
        if (tokens.has(name)) uses.push({ name, file: '@ui-sdk/core/web.css', line: d.source.start.line })
    })
  }
  for (const { name, file, line, override, utility, story } of uses) {
    const t = tokens.get(name)
    if (!t) {
      if (!override && !utility && !locals.has(name) && !defaults.has(name))
        errors.push(file + ':' + line + ' Undefined ' + name)
      continue
    }
    if (!story && name.startsWith('--palette-')) errors.push(file + ':' + line + ' Private palette ' + name)
    if (override) t.overrides.push(file + ':' + line)
    else {
      t.consumers.push(file + ':' + line)
      mark(t, file)
    }
  }
  for (const token of tokens.values()) {
    if (!token.affectedFiles.size) errors.push('Unused token ' + token.name)
    token.affectedFiles = [...token.affectedFiles].sort()
    for (const dep of token.dependencies) {
      const target = tokens.get(dep)
      if (target) target.dependents.push(token.name)
    }
  }
  return { errors, review, tokens: [...tokens.values()] }
}
