import type { QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { HomeIcon } from '@solar-icons/react/linear'
import { createRootRouteWithContext, HeadContent, Link, Scripts } from '@tanstack/react-router'
import { AppTheme, browserThemeColors, themeBootstrap } from '../shared/theme/theme'
import '../styles.css'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content' },
      { title: 'Shiba' },
      { name: 'theme-color', content: browserThemeColors.light, media: '(prefers-color-scheme: light)' },
      { name: 'theme-color', content: browserThemeColors.dark, media: '(prefers-color-scheme: dark)' },
    ],
    links: [
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'apple-touch-icon', href: '/assets/brand/touch-180.png' },
      { rel: 'icon', type: 'image/webp', href: '/assets/brand/shiba-mark.webp' },
    ],
  }),
  shellComponent: ({ children }) => (
    <html lang="en" suppressHydrationWarning>
      <head><HeadContent /><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body>
        <AppTheme><main>{children}</main></AppTheme>
        <OfflineSupport /><Scripts />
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

function OfflineSupport() {
  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Offline support unavailable', error))
    }
  }, [])
  return null
}
