import { useRef } from 'react'
import { MonitorIcon } from '@solar-icons/react/linear'
import { Button } from '@ui-sdk/react/button'
import { appIds, apps, type AppId } from './apps'
import type { DesktopBarProps } from './bars'

export function Taskbar({ windows }: DesktopBarProps) {
  const visibleBeforeHide = useRef<AppId[]>([])
  const running = windows.windows
  const toggleLabel = windows.active ? 'Show desktop' : 'Restore windows'
  if (!running.length) return null

  function toggleDesktop() {
    if (windows.active) {
      visibleBeforeHide.current = running.filter(item => !item.minimized).map(item => item.id)
      visibleBeforeHide.current.forEach(windows.minimize)
      return
    }
    const restore = visibleBeforeHide.current.filter(id => running.some(item => item.id === id))
    const targets = restore.length ? restore : running.map(item => item.id)
    targets.forEach(windows.open)
    visibleBeforeHide.current = []
  }

  return <footer className="flex h-9 min-w-0 items-center gap-2 border-t border-[var(--rim)] bg-[var(--bar-fill)] px-2 text-[var(--text)]">
    <nav aria-label="Running windows" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1 py-0.5">
      {appIds.map(id => {
        const item = running.find(win => win.id === id)
        if (!item) return null
        const active = id === windows.active
        const action = active ? 'Minimize ' : item.minimized ? 'Restore ' : 'Switch to '
        const { name, icon, filled } = apps[id]
        const Icon = active ? filled : icon
        const label = action + name
        return <Button key={id} type="button" title={label} aria-label={label}
          aria-current={active || undefined} data-minimized={item.minimized || undefined}
          onClick={() => {
            visibleBeforeHide.current = []
            if (active) windows.minimize(id)
            else windows.open(id)
          }}
          className="relative flex h-7 shrink-0 items-center gap-1.5 rounded-[var(--room-radius)] border-0 bg-transparent px-2 text-xs text-[var(--muted)] shadow-none hover:bg-[var(--raised)] aria-[current=true]:bg-[var(--raised)] aria-[current=true]:text-[var(--text)]">
          <Icon size={14} aria-hidden="true" /><span className="whitespace-nowrap">{name}</span>
          {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 mx-auto h-0.5 w-3 rounded-full bg-[var(--accent)]" />}
          {item.minimized && <span aria-hidden="true" className="h-px w-2 shrink-0 bg-current" />}
        </Button>
      })}
    </nav>
    <Button type="button" onClick={toggleDesktop} aria-label={toggleLabel} title={toggleLabel}
      className="flex h-7 shrink-0 items-center gap-1.5 border-0 bg-transparent px-2 text-xs text-[var(--text)] shadow-none hover:bg-[var(--chrome)]">
      <MonitorIcon size={14} aria-hidden="true" /><span className="max-sm:hidden">{toggleLabel}</span>
    </Button>
  </footer>
}
