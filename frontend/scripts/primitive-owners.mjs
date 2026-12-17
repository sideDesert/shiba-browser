const elements = {
  input: 'input', textarea: 'input', button: 'button', select: 'select', option: 'select',
  optgroup: 'select', datalist: 'input', label: 'field', dialog: 'dialog',
  progress: 'progress', meter: 'meter', details: 'disclosure', summary: 'disclosure',
}

const sdkOwners = {
  textarea: 'input', 'alert-dialog': 'dialog', command: 'command-palette',
  menubar: 'menu', resizable: 'split-pane', primitive: 'window',
}

function literal(node) {
  if (!node) return
  if (node.type === 'StringLiteral') return node.value
  if (node.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked
}

const builtins = new Set(['createElement', 'jsx', 'jsxs', 'jsxDEV'])

export function elementFactories(program) {
  const names = new Set(builtins)
  for (const entry of program.body) {
    if (entry.type !== 'ImportDeclaration' || !['react', 'react/jsx-runtime', 'react/jsx-dev-runtime'].includes(entry.source.value)) continue
    for (const spec of entry.specifiers) {
      if (spec.type === 'ImportSpecifier' && builtins.has(spec.imported.name)) names.add(spec.local.name)
    }
  }
  return names
}

export function primitiveViolation(file, node, factories = builtins) {
  let tag
  let source
  if (node.type === 'JSXOpeningElement') tag = node.name.name
  if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].includes(node.type)) {
    source = literal(node.source)
  }
  if (node.type === 'CallExpression') {
    const fn = node.callee
    const name = fn.type === 'MemberExpression' ? (fn.computed ? literal(fn.property) : fn.property.name) : fn.name
    if (factories.has(name)) tag = literal(node.arguments[0])
    if (name === 'require' || fn.type === 'Import') source = literal(node.arguments[0])
  }
  let owner
  if (typeof tag === 'string' && Object.hasOwn(elements, tag)) owner = elements[tag]
  else if (source === '@ui-sdk/react' || source && source.startsWith('@ui-sdk/react/')) {
    const part = source.split('/')[2]
    if (!part || part === '..' || source.split('/').length !== 3) return 'Use a shared primitive from src/components/ui'
    owner = Object.hasOwn(sdkOwners, part) ? sdkOwners[part] : part
  } else return
  const path = 'src/components/ui/' + owner + '.tsx'
  if (file !== path) return (tag ? '<' + tag + '>' : source) + ' belongs in ' + path + '. Use its shared control.'
}
