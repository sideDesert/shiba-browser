import { createElement } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createQueryClient } from './lib/query'
import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const queryClient = createQueryClient()
  return createRouter({
    routeTree, scrollRestoration: true, context: { queryClient },
    Wrap: ({ children }) => createElement(QueryClientProvider, { client: queryClient }, children),
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
