import { useState } from 'react'
import type { AppId } from './apps'

type AppWindow = { id: AppId; minimized: boolean; maximized: boolean }

export function useWindows(initialBrowser = false) {
  const [windows, setWindows] = useState<AppWindow[]>(() => {
    const initial: AppId[] = ['rooms']
    if (initialBrowser) initial.push('browser')
    return initial.map(id => ({ id, minimized: false, maximized: false }))
  })
  const activeWindow = windows.filter(window => !window.minimized).at(-1)
  const active = activeWindow && activeWindow.id

  function open(id: AppId) {
    setWindows(current => {
      const previous = current.find(window => window.id === id)
      if (previous && previous === current.at(-1) && !previous.minimized) return current
      return [
        ...current.filter(window => window.id !== id),
        { id, minimized: false, maximized: previous ? previous.maximized : false },
      ]
    })
  }

  return {
    windows,
    active,
    open,
    close: (id: AppId) => setWindows(current => current.filter(window => window.id !== id)),
    minimize: (id: AppId) => setWindows(current => current.map(window =>
      window.id === id ? { ...window, minimized: true } : window)),
    maximize: (id: AppId) => setWindows(current => current.map(window =>
      window.id === id ? { ...window, maximized: !window.maximized } : window)),
  }
}

export type Windows = ReturnType<typeof useWindows>
