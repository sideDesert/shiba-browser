export function paths(graph, start = 'rooms') {
  const routes = [[start]]
  const seen = new Set()
  function visit(path) {
    const node = path.at(-1)
    if (!Object.hasOwn(graph, node)) throw Error('Unknown state ' + node)
    if (seen.has(node)) return
    seen.add(node)
    for (const next of Object.keys(graph[node].edges)) {
      const route = [...path, next]
      routes.push(route)
      visit(route)
    }
  }
  visit(routes[0])
  for (const node of Object.keys(graph)) if (!seen.has(node)) throw Error('Unreachable state ' + node)
  return routes
}
