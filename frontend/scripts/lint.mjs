import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { parse } from '@babel/parser'
import postcss from 'postcss'

const ignored = new Set(['node_modules', 'dist', '.output', '.tanstack', '.git'])
const extensions = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.css'])

function isRegExpConstructor(node) {
  if (node.type === 'Identifier') return node.name === 'RegExp'
  if (node.type !== 'MemberExpression') return false
  return ['globalThis', 'window', 'self'].includes(node.object.name) &&
    (node.computed ? node.property.value : node.property.name) === 'RegExp'
}

function inspect(file) {
  const source = readFileSync(file, 'utf8')
  function report(line, message) {
    console.error(file + ':' + line + ' ' + message)
    process.exitCode = 1
  }

  const lines = source.split('\n').length - Number(source.endsWith('\n'))
  if (lines > 650) report(651, 'File exceeds 650 lines (' + lines + ')')

  const extension = extname(file)
  if (extension === '.css') {
    postcss.parse(source, { from: file }).walkComments(comment => {
      report(comment.source.start.line, 'Comments are forbidden')
    })
    return
  }

  const plugins = []
  if (['.ts', '.tsx', '.mts', '.cts'].includes(extension)) plugins.push('typescript')
  if (['.tsx', '.jsx'].includes(extension)) plugins.push('jsx')
  const ast = parse(source, { sourceType: 'unambiguous', plugins, attachComment: false })
  for (const comment of ast.comments) report(comment.loc.start.line, 'Comments are forbidden')

  const bannedHooks = new Set(['useMemo', 'useCallback'])
  const reportedHooks = new Set()

  const feature = file.startsWith('src/') && !file.startsWith('src/components/ui/')

  function visit(node) {
    if (!node || typeof node !== 'object') return
    if (feature && node.type === 'ImportDeclaration' &&
      (node.source.value === '@ui-sdk/react' || node.source.value.startsWith('@ui-sdk/react/'))) {
      report(node.loc.start.line, 'Use a shared control from src/components/ui')
    }
    if (feature && node.type === 'JSXOpeningElement' && ['button', 'input', 'select', 'textarea'].includes(node.name.name)) {
      const hidden = node.name.name === 'input' && node.attributes.some(attribute =>
        attribute.type === 'JSXAttribute' && attribute.name.name === 'type' && attribute.value && attribute.value.value === 'hidden')
      if (!hidden) report(node.loc.start.line, 'Use a shared control for <' + node.name.name + '> from src/components/ui')
    }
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
    for (const [key, child] of Object.entries(node)) {
      if (!['loc', 'extra'].includes(key)) visit(child)
    }
  }
  visit(ast.program)
}

function lintDirectory(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory() && !ignored.has(entry.name)) lintDirectory(path)
    if (entry.isFile() && path !== 'src/routeTree.gen.ts' && extensions.has(extname(path))) inspect(path)
  }
}

lintDirectory('.')
