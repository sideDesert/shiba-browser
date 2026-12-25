import selectorParser from 'postcss-selector-parser'
import { utilities, utilityStyles } from './utility-styles.mjs'

const lounge = 'src/application/lounge/aqua/styles.ts'
const surfaces = [
  [lounge, '.aq-quote', 'aqua.quote'],
  [lounge, '.aq-compose', 'aqua.compose'],
  ['src/components/ui/input.tsx', '[data-shiba-field].tomoshibi-input', 'fieldInputClasses'],
]

const findings = []
const classes = surfaces.map(([file, , name]) => utilities(file, name))
const css = await utilityStyles(classes)
for (const [index, [file, selector]] of surfaces.entries()) {
  const tokens = classes[index]
  const suffix = file === lounge ? '' : '.tomoshibi-input'
  let found = false
  css.walkRules(rule => {
    const nodes = selectorParser().astSync(rule.selector).first.nodes
    const [utility, ...rest] = nodes
    if (utility.type !== 'class' || !tokens.has(utility.value)) return
    const target = rest.join('')
    if (target !== suffix && target !== suffix + '::before' && target !== '') return
    const line = tokens.get(utility.value)
    rule.walkDecls(decl => {
      if (['background', 'background-color'].includes(decl.prop) && decl.value !== 'transparent') {
        if (target.startsWith(suffix)) found = true
        if (!decl.value.includes('var(') || decl.value.startsWith('var(--color-')) {
          findings.push({ file, selector, line, issue: 'Use a theme token for the surface' })
        }
      }
      if (decl.prop === 'opacity' && !['1', '100%'].includes(decl.value)) {
        findings.push({ file, selector, line, issue: 'Tint the background without fading child text' })
      }
    })
  })
  if (!found) findings.push({ file, selector, issue: 'Missing distinct background' })
}
console.log(JSON.stringify({ surfaces, findings }))
if (findings.length) process.exitCode = 1
