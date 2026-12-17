import { useEffect } from 'react'

export function useNotificationCount(count: number | undefined, path: string) {
  useEffect(() => {
    if (!count) return
    const title = document.title
    const withCount = '(' + count + ') ' + title
    document.title = withCount
    return () => {
      if (document.title === withCount) document.title = title
    }
  }, [count, path])

  useEffect(() => {
    if (count !== undefined && typeof navigator.setAppBadge === 'function') {
      void navigator.setAppBadge(count).catch(() => {})
    }
  }, [count])

  useEffect(() => () => {
    if (typeof navigator.setAppBadge === 'function') void navigator.setAppBadge(0).catch(() => {})
  }, [])
}
