import { parse } from '@babel/parser'

export function visitNodes(node, inspect) {
  if (!node || !node.type || inspect(node) === false) return
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value) visitNodes(child, inspect)
    } else if (value && typeof value === 'object') visitNodes(value, inspect)
  }
}

export function parseSource(source, plugins = ['typescript', 'jsx'], sourceType = 'module') {
  return parse(source, { plugins, sourceType, attachComment: false })
}
