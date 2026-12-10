import { useEffect, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { AppIcon, apps, shortcutAppIds } from './apps'
import type { Windows } from './windows'

export type DesktopBarProps = { windows: Windows }

export function TopBar({ windows }: DesktopBarProps) {
  const [clock, setClock] = useState('')
  useEffect(() => {
    const formatter = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
    const tick = () => setClock(formatter.format(new Date()))
    tick()
    const timer = setInterval(tick, 15000)
    return () => clearInterval(timer)
  }, [])
  return <header className="desk-topbar flex h-(--desktop-bar-height) items-center gap-2 whitespace-nowrap border-b border-[var(--rim)]
    bg-[var(--bar-fill)] py-1 px-2.5 text-xs leading-none text-[var(--text)] [--desktop-bar-height:--spacing(8)]">
    <span className="truncate">{windows.active ? apps[windows.active].name : 'Desktop'}</span>
    <time className="ms-auto tabular-nums">{clock}</time>
  </header>
}

export function DesktopShortcuts({ windows }: DesktopBarProps) {
  return <nav aria-label="Desktop shortcuts" className="grid min-h-0 content-start justify-items-center gap-y-3 overflow-y-auto
        px-1 pt-3 pb-2 max-[660px]:grid-cols-4 max-[660px]:px-1 max-[660px]:py-1.5">
    {shortcutAppIds.map(id => {
      const active = windows.active === id
      return <Button key={id} onClick={() => windows.open(id)}
        aria-label={'Open ' + apps[id].name} aria-current={active || undefined}
        className="group flex h-auto min-h-12 min-w-0 w-full max-w-16 flex-col items-center justify-center gap-1.5 border-0
          bg-transparent px-0 py-1 shadow-none hover:bg-white/15 focus-visible:bg-white/20
          [&_.desk-icon]:size-12 [&_.desk-icon]:rounded-xl [&_.desk-icon_svg]:size-6
          max-[660px]:[&_.desk-icon]:size-10 max-[660px]:[&_.desk-icon_svg]:size-5
          [&_.desk-icon]:bg-linear-to-b [&_.desk-icon]:from-white/30 [&_.desk-icon]:to-transparent
          [&_.desk-icon]:shadow-[inset_0_1px_0_#ffffff70,0_2px_4px_#25142165]
          [&_.desk-icon]:transition-transform [&_.desk-icon]:duration-150 [&_.desk-icon]:ease-out
          active:[&_.desk-icon]:scale-95 motion-reduce:[&_.desk-icon]:transition-none">
        <AppIcon id={id} selected={active} />
        <span className="rounded-[var(--room-radius)] bg-[#251b29]/80 px-1.5 py-0.5 text-[11px] leading-[14px] max-[660px]:px-1
          whitespace-nowrap font-medium text-white group-aria-[current=true]:bg-[var(--workbench)] group-aria-[current=true]:text-[var(--text)]">{apps[id].name}</span>
      </Button>
    })}
  </nav>
}
