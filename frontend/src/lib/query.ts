import { QueryClient } from '@tanstack/react-query'

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { retry: false, networkMode: 'always', gcTime: 0 },
    },
  })
}

export function runMutation<T>(client: QueryClient, mutationFn: () => Promise<T>) {
  return client.getMutationCache().build(client, client.defaultMutationOptions({ mutationFn })).execute(undefined)
}
