import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const surfaces = [
  ['src/features/rooms/chat/chat-interactions.css', '.reply-preview'],
  ['src/components/ui/input.css', '.shiba-input-action:has(> [data-size="composer"]):has(> textarea)'],
]
const findings = []
for (const [file, selector] of surfaces) {
  const css = postcss.parse(readFileSync(file, 'utf8'), { from: file })
  let found = false
  css.walkRules(rule => {
    if (!rule.selectors.some(value => value === selector || value === selector + '::before')) return
    rule.walkDecls(decl => {
      const line = decl.source.start.line
      if (['background', 'background-color'].includes(decl.prop) && decl.value !== 'transparent') {
        found = true
        if (!decl.value.includes('var(')) findings.push({ file, selector, line, issue: 'Use a theme token for the surface' })
      }
      if (decl.prop === 'opacity' && decl.value !== '1') {
        findings.push({ file, selector, line, issue: 'Tint the background without fading child text' })
      }
    })
  })
  if (!found) findings.push({ file, selector, issue: 'Missing distinct background' })
}
console.log(JSON.stringify({ surfaces, findings }))
if (findings.length) process.exitCode = 1
