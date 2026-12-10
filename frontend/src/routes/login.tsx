import { createFileRoute, redirect } from '@tanstack/react-router'
import { LoginPage } from '../features/auth/login-page'
import { readLoginSearch, type LoginSearch } from '../features/auth/login-state'
import { getAuthSession } from '../features/auth/server/session'

export const Route = createFileRoute('/login')({
  validateSearch: readLoginSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }): Promise<LoginSearch> => {
    let session
    try {
      session = await getAuthSession()
    } catch {
      return { ...deps, error: 'unavailable' }
    }
    if (session) throw redirect({ href: deps.next ?? '/' })
    return deps
  },
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  component: LoginRoute,
})

function LoginRoute() {
  return <LoginPage {...Route.useLoaderData()} />
}
