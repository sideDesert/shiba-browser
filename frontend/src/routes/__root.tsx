import { HomeIcon } from '@solar-icons/react/linear'
import { createRootRoute, HeadContent, Link, Scripts } from '@tanstack/react-router'
import { AppTheme, themeBootstrap } from '../shared/theme/theme'
import stylesheet from '../styles.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Shiba' },
    ],
    links: [
      { rel: 'stylesheet', href: stylesheet },
      { rel: 'icon', type: 'image/webp', href: '/assets/brand/shiba-mark.webp' },
    ],
  }),
  shellComponent: ({ children }) => (
    <html lang="en" suppressHydrationWarning>
      <head><HeadContent /><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body>
        <AppTheme><main>{children}</main></AppTheme>
        <Scripts />
      </body>
    </html>
  ),
  notFoundComponent: () => (
    <div className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <Link className="inline-flex items-center gap-2 font-medium underline" to="/">
        <HomeIcon size={20} aria-hidden="true" />
        Return to Shiba
      </Link>
    </div>
  ),
})
