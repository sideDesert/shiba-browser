import { readFileSync } from 'node:fs'
import { parseSource } from './syntax.mjs'
import postcss from 'postcss'
import { compile } from 'tailwindcss'

export function utilities(file, name) {
  const [owner, property] = name.split('.')
  const ast = parseSource(readFileSync(file, 'utf8'))
  for (const statement of ast.program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if (!declaration || declaration.type !== 'VariableDeclaration') continue
    for (const { id, init } of declaration.declarations) {
      if (id.name !== owner) continue
      const value = property ? init.properties.find(entry => entry.key.name === property).value : init
      if (value.type !== 'StringLiteral' && (value.type !== 'TemplateLiteral' || value.expressions.length))
        throw Error('Expected static classes for ' + name + ' in ' + file)
      const classes = value.type === 'StringLiteral' ? value.value : value.quasis[0].value.cooked
      return new Map(classes.split('\n').flatMap((line, i) =>
        line.trim().split(' ').filter(Boolean).map(token => [token, value.loc.start.line + i])))
    }
  }
  throw Error('Missing class list ' + name + ' in ' + file)
}

export async function utilityStyles(classes) {
  const framework = readFileSync(new URL(import.meta.resolve('tailwindcss/theme.css')), 'utf8')
  const styles = postcss.parse(readFileSync('src/styles.css', 'utf8'))
  const definitions = styles.nodes
    .filter(rule => ['custom-variant', 'utility', 'theme'].includes(rule.name))
    .map(rule => rule.nodes ? rule.toString() : rule.toString() + ';')
    .join('\n')
  const compiler = await compile([framework, definitions, '@tailwind utilities;'].join('\n'))
  return postcss.parse(compiler.build(classes.flatMap(tokens => [...tokens.keys()])))
}
