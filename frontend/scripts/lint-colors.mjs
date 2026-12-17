import { readFileSync } from 'node:fs'
import postcss from 'postcss'

// Only surfaces intended to stand apart belong here. Transparent layout wrappers are normal.
const surfaces = new Map([
  ['.reply-preview', false],
  ['.room-chat-footer .shiba-input-action', false],
])
const findings = []
const file = 'src/features/rooms/chat/chat-interactions.css'
const css = postcss.parse(readFileSync(file, 'utf8'), { from: file })
css.walkRules(rule => {
  for (const selector of rule.selectors) {
    const target = selector.replace(/::before$/, '')
    if (!surfaces.has(target)) continue
    rule.walkDecls(decl => {
      if (/^background(-color)?$/.test(decl.prop) && decl.value !== 'transparent') {
        surfaces.set(target, true)
        if (!decl.value.includes('var(')) findings.push({ selector, line: decl.source.start.line, issue: 'Use a theme token for the surface' })
      }
      if (decl.prop === 'opacity' && decl.value !== '1') {
        findings.push({ selector, line: decl.source.start.line, issue: 'Tint the background without fading child text' })
      }
    })
  }
})
for (const [selector, found] of surfaces) {
  if (!found) findings.push({ selector, issue: 'Missing distinct background' })
}
console.log(JSON.stringify({ file, findings }))
if (findings.length) process.exitCode = 1
