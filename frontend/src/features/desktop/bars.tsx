import type { ReactNode } from 'react'
import { Clock } from '../../components/ui/clock'
import { Button } from '../../components/ui/button'
import { AppIcon, apps, shortcutAppIds } from './apps'
import type { Windows } from './windows'

export type DesktopBarProps = { notificationButton?: ReactNode; windows: Windows; chatCount?: number; requestCount?: number; openRequests?: () => void }

export function TopBar({ notificationButton, windows, requestCount = 0, openRequests }: DesktopBarProps) {
  return <header className="desk-topbar flex h-(--desktop-bar-height) items-center gap-2 whitespace-nowrap border-b border-[var(--rim)]
    bg-(--desktop-bar-default-background) py-1 px-2.5 text-xs leading-none text-[var(--text)] [--desktop-bar-height:--spacing(8)]">
    <span className="truncate">{windows.active ? apps[windows.active].name : 'Desktop'}</span>
    <span className="ms-auto" />
    {requestCount > 0 && <Button variant="ghost" className="[--button-size:--spacing(6)]" onClick={openRequests}>
      {requestCount} friend request{requestCount > 1 ? 's' : ''}
    </Button>}
    {notificationButton}
    <Clock className="tabular-nums" />
  </header>
}

export function DesktopShortcuts({ windows, mobile, chatCount = 0, requestCount = 0 }: DesktopBarProps & { mobile: boolean }) {
  return <nav aria-label="Desktop shortcuts" className="grid min-h-0 content-start justify-items-center gap-y-3 overflow-y-auto
        px-1 pt-3 pb-2 max-[660px]:grid-cols-5 max-[660px]:px-1 max-[660px]:py-1.5">
    {shortcutAppIds.map(id => {
      const active = windows.active === id
      const badgeCount = id === 'friends' ? requestCount : id === 'chat' ? chatCount : 0
      return <Button variant="unstyled" key={id} onClick={() => windows.open(id)}
        aria-label={'Open ' + apps[id].name} aria-current={active || undefined}
        aria-description={badgeCount > 0 ? id === 'chat' ? badgeCount + ' unread' : badgeCount + ' pending friend ' + (badgeCount === 1 ? 'request' : 'requests') : undefined}
        className="group flex h-auto min-h-12 min-w-0 w-full max-w-16 flex-col items-center justify-center gap-1.5 border-0
          bg-transparent px-0 py-1 shadow-none hover:bg-(--desktop-shortcut-hover-background) focus-visible:bg-(--desktop-shortcut-focus-background)
          [&_.desk-icon]:size-12 [&_.desk-icon]:rounded-xl [&_.desk-icon_svg]:size-6
          max-[660px]:[&_.desk-icon]:size-10 max-[660px]:[&_.desk-icon_svg]:size-5
          [&_.desk-icon]:transition-transform [&_.desk-icon]:duration-150 [&_.desk-icon]:ease-out
          active:[&_.desk-icon]:scale-95 motion-reduce:[&_.desk-icon]:transition-none">
        <AppIcon id={id} selected={mobile && active} badgeCount={badgeCount} />
        <span className="rounded-md bg-(--desktop-shortcut-default-label-background) px-1.5 py-0.5 text-[11px] leading-[14px] max-[660px]:px-1
          whitespace-nowrap font-medium text-(--desktop-shortcut-default-label-text) group-aria-[current=true]:bg-[var(--workbench)] group-aria-[current=true]:text-[var(--text)]">{apps[id].name}</span>
      </Button>
    })}
  </nav>
}
