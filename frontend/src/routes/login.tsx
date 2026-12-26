import { RoutePending } from '../features/auth/route-pending'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { LoginPage } from '../features/auth/login-page'
import { readLoginSearch, type LoginSearch } from '../features/auth/login-state'
import { checkSession } from '../features/auth/require-session'

export const Route = createFileRoute('/login')({
  validateSearch: readLoginSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, context }): Promise<LoginSearch & { sessionUnavailable?: boolean }> => {
    let session
    try {
      session = await checkSession(context.queryClient)
    } catch {
      return { ...deps, sessionUnavailable: true }
    }
    if (session) throw redirect({ href: deps.next ?? '/' })
    return deps
  },
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  pendingMs: 180,
  pendingMinMs: 0,
  pendingComponent: () => <RoutePending label="Checking your session…" />,
  component: LoginRoute,
})

function LoginRoute() {
  const { sessionUnavailable, ...login } = Route.useLoaderData()
  if (sessionUnavailable) return <RoutePending label="Couldn’t check your session. Please try again." retryHref={login.next ?? '/'} />
  return <LoginPage {...login} />
}
