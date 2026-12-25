import { readFileSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import postcss from 'postcss'

import { utilities, utilityStyles } from './utility-styles.mjs'
import selectorParser from 'postcss-selector-parser'

const shells = new Set([
  'shiba-search',
  'shiba-input-action',
  'shiba-command-search',
  'shiba-select',
  'shiba-photo-overlay',
])
const sides = ['top', 'right', 'bottom', 'left', 'block', 'inline']
const logical = ['block', 'inline'].flatMap(axis => [axis + '-start', axis + '-end'])
const borderProperties = new Set(['border', ...[...sides, ...logical].map(side => 'border-' + side)]
  .flatMap(prop => [prop, prop + '-width', prop + '-color', prop + '-style']))

function fieldTarget(selector) {
  let shell = false,
    input = false,
    field = false,
    focus = false,
    parentShell = false
  for (const node of selector.nodes) {
    if (node.type === 'combinator') {
      parentShell = parentShell || shell
      shell = input = field = false
    }
    if (node.type === 'class' && shells.has(node.value)) shell = true
    if (node.type === 'attribute' && node.attribute === 'data-shiba-field') field = true
    if (node.type === 'tag' || (node.type === 'attribute' && node.attribute === 'data-slot')) {
      if (node.value === 'input' || node.value === 'textarea') input = true
    }
    if (node.type !== 'pseudo') continue
    if ([':focus', ':focus-within', ':focus-visible'].includes(node.value)) focus = true
    if (node.value === ':is' || node.value === ':where') {
      for (const branch of node.nodes) {
        const nested = fieldTarget(branch)
        shell ||= nested.shell
        input ||= nested.input
        field ||= nested.field
        focus ||= nested.focus
      }
    }
  }
  return { shell, input, field, focus, embedded: parentShell && input && !field }
}

function normalize(value) {
  const words = []
  let word = ''
  for (const char of value + ' ') {
    if (char.trim()) word += char
    else if (word) {
      words.push(word === '0.0625rem' ? '1px' : word)
      word = ''
    }
  }
  return words.join(' ')
}

export function inspectBorders(css, path) {
  const findings = []
  const parser = selectorParser()
  css.walkRules((rule) => {
    if (
      !rule.selector.includes('shiba-') &&
      !rule.selector.includes('input') &&
      !rule.selector.includes('textarea')
    )
      return
    for (const branch of parser.astSync(rule.selector).nodes) {
      const { shell, field, input, embedded, focus } = fieldTarget(branch)
      if (!shell && !field && !input) continue
      const selector = branch.toString().trim()
      const color = focus ? 'var(--field-focus)' : 'var(--rim)'
      for (const d of rule.nodes) {
        if (d.type !== 'decl') continue
        const prop = d.prop
        const value = normalize(d.value)
        let allowed
        if (prop === '--field-border') allowed = [color]
        else if (prop === 'outline-offset') allowed = ['0px', '0', '0rem']
        else if (prop === 'outline' || prop.startsWith('outline-') || prop === 'box-shadow')
          allowed = ['none', '0', '0px', '0rem']
        else if (borderProperties.has(prop)) {
          const colors = [color, 'var(--field-border)']
          if (prop.endsWith('style') && value === 'var(--tw-border-style)' &&
              rule.some(node => node.prop === 'border-width' && node.value === '0px')) continue
          if (embedded) allowed = ['0', 'none', '0px', 'transparent']
          else if (prop.endsWith('width')) allowed = ['1px']
          else if (prop.endsWith('style')) allowed = ['solid']
          else if (prop.endsWith('color')) allowed = colors
          else allowed = colors.map((c) => '1px solid ' + c)
        } else continue
        if (!allowed.includes(value))
          findings.push({
            rule: 'field.' + prop,
            source: path + ':' + d.source.start.line,
            selector,
            state: focus ? 'focus' : 'base',
            actual: d.toString(),
            expected: allowed[0],
          })
      }
    }
  })
  return findings
}
export async function fieldUtilities() {
  const groups = [
    ['input', 'fieldChromeClasses', '[data-shiba-field]'],
    ['input', 'fieldInputClasses', '[data-shiba-field]'],
    ['input', 'embeddedFieldClasses', '.shiba-search'],
    ['search-field', 'shibaSearchClasses', '.shiba-search'],
    ['photo-input', 'shibaPhotoOverlayClasses', '.shiba-photo-overlay'],
    ['analog-slider', 'analogSliderClasses', '.analog-slider'],
  ].map(([owner, name, selector]) => {
    const path = 'src/components/ui/' + owner + '.tsx'
    return { path, selector, tokens: utilities(path, name) }
  })
  const css = await utilityStyles(groups.map(group => group.tokens))
  const findings = []
  css.walkRules(rule => {
    const selector = selectorParser().astSync(rule.selector).first
    const utility = selector.first
    if (utility.type !== 'class') return
    for (const { path, selector: target, tokens } of groups) {
      const line = tokens.get(utility.value)
      if (!line) continue
      const copy = rule.clone({ selector: target + selector.nodes.slice(1).join('') })
      for (const finding of inspectBorders(postcss.root({ nodes: [copy] }), path)) {
        findings.push({ ...finding, source: path + ':' + line })
      }
    }
  })
  return findings
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = readdirSync('src', { recursive: true })
    .filter((f) => f.endsWith('.css'))
    .sort()
  const findings = files.flatMap((file) => {
    const path = 'src/' + file
    return inspectBorders(postcss.parse(readFileSync(path, 'utf8'), { from: path }), path)
  })
  findings.push(...await fieldUtilities())
  console.log(JSON.stringify({ files: files.length, findings }))
  process.exitCode = findings.length ? 1 : 0
}
