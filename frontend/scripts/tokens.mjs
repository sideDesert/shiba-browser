import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { audit, directory, tokenLayers } from './token-audit.mjs'

const read = (path) => readFileSync(path, 'utf8')
const files = {}
for (const root of ['src', 'stories']) for (const name of readdirSync(root, { recursive: true }).sort()) {
  if (
    !['.css', '.ts', '.tsx', '.js', '.jsx'].some((ext) => name.endsWith(ext)) ||
    name === 'routeTree.gen.ts'
  )
    continue
  files[root + '/' + name] = read(root + '/' + name)
}
const resolve = createRequire(import.meta.url).resolve
const framework = read(resolve('tailwindcss/theme.css'))
const sdk = read(resolve('@ui-sdk/core/web.css'))
const distinctions = JSON.parse(read(directory + 'distinctions.json'))
const { errors, review, tokens } = audit(
  files,
  JSON.parse(read(directory + 'guidance.json')),
  framework,
  sdk,
  distinctions,
)
const args = process.argv.slice(2)
if (errors.length || args.includes('--lint')) {
  console.log(JSON.stringify({ count: tokens.length, errors, review }, null, 2))
  if (errors.length) process.exitCode = 1
} else {
  const search = args
    .filter((a) => a !== '--static')
    .join(' ')
    .toLowerCase()
  if (!args.includes('--static')) {
    const { resolveTokens } = await import('./token-values.mjs')
    const css = tokenLayers(files['src/styles.css']).map(layer => layer.toString()).join('\n')
    const resolved = await resolveTokens(css, framework, tokens)
    for (const t of tokens) {
      t.resolved = resolved[t.name]
      if (!t.resolved.light || !t.resolved.dark) throw Error('Unresolved token ' + t.name)
    }
  }
  const matches = tokens.filter((t) =>
    [t.name, t.purpose, t.value, ...Object.values(t.resolved || {}), ...t.affectedFiles].some((s) =>
      s.toLowerCase().includes(search),
    ),
  )
  console.log(JSON.stringify(matches, null, 2))
}
