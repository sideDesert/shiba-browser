import { createFileRoute, notFound } from '@tanstack/react-router'
import { Playground } from '../features/playground/playground'

export const Route = createFileRoute('/playground')({
  head: () => ({ meta: [{ title: 'Component playground · Shiba' }] }),
  validateSearch: (search): { component?: string; v?: number; data?: 'worst' | 'empty' | 'one' | 'large' } => ({
    data: search.data === 'worst' || search.data === 'empty' || search.data === 'one' || search.data === 'large' ? search.data : undefined,
    component: typeof search.component === 'string' ? search.component : undefined,
    v: typeof search.v === 'number' && Number.isSafeInteger(search.v) ? search.v : undefined,
  }),
  loaderDeps: ({ search }) => ({ id: search.component ?? 'primary-button' }),
  loader: async ({ deps }) => {
    const { findPrototype } = await import('../features/playground/catalog')
    if (!findPrototype(deps.id)) throw notFound()
    return deps.id
  },
  component: () => <Playground prototypeId={Route.useLoaderData()} />,
})
