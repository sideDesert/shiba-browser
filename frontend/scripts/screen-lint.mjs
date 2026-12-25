import { baseUtility } from './tailwind-utility.mjs'

const screenFiles = ['settings', 'account-preview', 'appearance-preview', 'about', 'screen-message', 'system-panel', 'selection-label']

export function isScreenFile(file) {
  return screenFiles.some(name => file.startsWith('src/application/service/' + name))
}

const paint = new Set(['background', 'backgroundColor', 'backgroundImage', 'boxShadow', 'fill'])
const clear = new Set(['transparent', 'none', 'var(--ink)'])

export function checkScreenStyles(file, css, report) {
  css.walkRules(rule => {
    if (!isScreenFile(file) && !rule.selector.includes("[data-variant='screen']")) return
    if (rule.selector.includes(':not(:where([data-variant=')) return
    if (rule.selectors.every(selector => selector.endsWith('.tube-frame') ||
        selector.startsWith('.tube-frame[data-finish]:not('))) return
    const masked = rule.some(node => node.prop === 'mask-mode' && node.value === 'luminance')
    rule.each(node => {
      if (node.type !== 'decl') return
      const key = node.prop.split('-').map((part, i) => i ? part.charAt(0).toUpperCase() + part.slice(1) : part).join('')
      if (!paint.has(key) || clear.has(node.value)) return
      if (masked && key === 'background' && node.value === 'currentColor') return
      report(node.source.start.line, 'Use matrix glyphs instead of solid display paint')
    })
  })
}

export function screenViolation(node) {
  if (node.type === 'JSXOpeningElement' && ['img', 'image', 'video', 'canvas', 'rect'].includes(node.name.name)) {
    return 'Render screen images with GlyphImage'
  }
  if (node.type !== 'JSXAttribute') return
  if (node.name.name === 'fill' && (!node.value || !clear.has(node.value.value))) return 'Avoid solid screen fills'
  if (node.name.name !== 'style' || !node.value) return
  const style = node.value.expression
  if (!style || style.type !== 'ObjectExpression') return
  for (const property of style.properties) {
    if (property.key && paint.has(property.key.name || property.key.value) && !clear.has(property.value.value)) {
      return 'Avoid inline screen paint'
    }
  }
}

export function screenUtilityViolation(node, screen) {
  const value = node.type === 'StringLiteral' ? node.value : node.type === 'TemplateElement' && node.value.raw
  if (!value) return
  const tokens = value.split('\n').join(' ').split(' ')
  for (const token of tokens) {
    if (!screen && !token.includes('data-[variant=screen]') && !token.includes('[data-variant=screen]>')) continue
    const utility = baseUtility(token)
    if (['bg-transparent', 'bg-none', 'fill-none', 'shadow-none'].includes(utility)) continue
    if (['bg-', 'fill-', 'shadow-'].some(prefix => utility.startsWith(prefix))) return 'Avoid solid screen paint'
    if (!utility.startsWith('[') || !utility.endsWith(']')) continue
    const [key, color] = utility.slice(1, -1).split(':')
    if (!['background', 'background-color', 'background-image', 'box-shadow', 'fill'].includes(key) || clear.has(color)) continue
    if (key === 'box-shadow' && tokens.includes('tube-glass')) continue
    if (color === 'currentColor' && tokens.includes(token.replace(utility, '[mask-mode:luminance]'))) continue
    return 'Avoid solid screen paint'
  }
}
