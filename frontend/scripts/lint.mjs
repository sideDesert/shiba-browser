import { checkScreenStyles, isScreenFile, screenUtilityViolation, screenViolation } from './screen-lint.mjs'
import { sizingGuard } from './shared-sizing.mjs'
import { elementFactories, primitiveViolation } from './primitive-owners.mjs'
import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { parseSource, visitNodes } from './syntax.mjs'
import postcss from 'postcss'

const ignored = new Set(['node_modules', 'dist', '.output', '.tanstack', '.git'])
const extensions = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.css'])

function isRegExpConstructor(node) {
  if (node.type === 'Identifier') return node.name === 'RegExp'
  if (node.type !== 'MemberExpression') return false
  return ['globalThis', 'window', 'self'].includes(node.object.name) &&
    (node.computed ? node.property.value : node.property.name) === 'RegExp'
}

const primitivesOnly = process.argv.includes('--primitives')

const sizes = sizingGuard()

function inspect(file) {
  const screen = isScreenFile(file)
  const app = file.startsWith('src/')
  const reportSize = (line, detail) => report(line, 'Use a named shared size variant instead of ' + detail)
  const source = readFileSync(file, 'utf8')
  function report(line, message) {
    console.error(file + ':' + line + ' ' + message)
    process.exitCode = 1
  }

  const lines = source.split('\n').length - Number(source.endsWith('\n'))
  if (!primitivesOnly && file !== 'src/styles.css' && lines > 650) report(651, 'File exceeds 650 lines (' + lines + ')')

  const extension = extname(file)
  if (extension.toLowerCase() === '.css') {
    if (file !== 'src/styles.css') return report(1, 'Use Tailwind utilities. Only src/styles.css may contain global CSS.')
    const css = postcss.parse(source, { from: file })
    checkScreenStyles(file, css, report)
    if (app) sizes.stylesheet(file, css, reportSize)
    if (!primitivesOnly) css.walkComments(comment => {
      report(comment.source.start.line, 'Comments are forbidden')
    })
    return
  }

  const plugins = []
  if (['.ts', '.tsx', '.mts', '.cts'].includes(extension)) plugins.push('typescript')
  if (['.tsx', '.jsx'].includes(extension)) plugins.push('jsx')
  const ast = parseSource(source, plugins, 'unambiguous')
  if (!primitivesOnly) for (const comment of ast.comments) report(comment.loc.start.line, 'Comments are forbidden')

  const checkSize = app && sizes.script(file, source, ast.program, reportSize)
  const factories = elementFactories(ast.program)
  const bannedHooks = new Set(['useMemo', 'useCallback'])
  const reportedHooks = new Set()

  visitNodes(ast.program, node => {
    if (checkSize) checkSize(node)
    const issue = primitiveViolation(file, node, factories) ||
      (screen && screenViolation(node)) ||
      ((screen || file === 'src/components/ui/tabs.tsx') && screenUtilityViolation(node, screen))
    if (issue) report(node.loc.start.line, issue)
    if (primitivesOnly) return
    let hook
    if (node.type === 'Identifier') hook = node.name
    if (node.computed && node.property && node.property.type === 'StringLiteral') hook = node.property.value
    if (node.key && node.key.type === 'StringLiteral') hook = node.key.value
    if (node.imported && node.imported.type === 'StringLiteral') hook = node.imported.value
    if (bannedHooks.has(hook) && !reportedHooks.has(node.start)) {
      report(node.loc.start.line, hook + ' is forbidden')
      reportedHooks.add(node.start)
    }
    if (node.type === 'TSAnyKeyword') report(node.loc.start.line, 'Explicit any is forbidden')
    if (node.optional && ['OptionalMemberExpression', 'OptionalCallExpression'].includes(node.type)) {
      report(node.loc.start.line, 'Optional chaining is forbidden')
    }
    const callsRegExp = ['CallExpression', 'OptionalCallExpression', 'NewExpression'].includes(node.type) &&
      isRegExpConstructor(node.callee)
    if (node.type === 'RegExpLiteral' || callsRegExp) report(node.loc.start.line, 'Regular expressions are forbidden')
  })
}

function lintDirectory(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory() && !ignored.has(entry.name)) lintDirectory(path)
    if (entry.isFile() && path !== 'src/routeTree.gen.ts' && extensions.has(extname(path).toLowerCase())) inspect(path)
  }
}

lintDirectory('.')
sizes.finish()
