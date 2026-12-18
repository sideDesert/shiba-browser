import './menu.css'
import type { ReactNode } from 'react'
import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/react/menu'
import { Menubar } from '@ui-sdk/react/menubar'

export function MenuBar({ label, children }: { label: string; children: ReactNode }) {
  return <Menubar aria-label={label} className="flex items-center gap-px border-0 bg-transparent p-0 shadow-none">{children}</Menubar>
}

export function MenuSection({ label, children }: { label: string; children: ReactNode }) {
  return <Menu>
    <MenuTrigger className="min-h-7 border-0 bg-transparent px-2 text-xs font-medium text-[var(--text)] shadow-none hover:bg-[var(--chrome)] data-open:bg-[var(--chrome)]">{label}</MenuTrigger>
    <MenuContent className="min-w-44 rounded-control-group border-[var(--rim)] bg-[var(--workbench)] [--surface-padding:--spacing(1)] [&_[data-slot=menu-item]]:rounded-inset text-xs text-[var(--text)] shadow-lg [--ui-muted:var(--chrome)]">{children}</MenuContent>
  </Menu>
}

export function MenuItemGroup({ label, children }: { label: string; children: ReactNode }) {
  return <>
    <MenuSeparator className="my-1 h-px bg-[var(--rim)]" />
    <MenuGroup><MenuGroupLabel className="px-2 py-1 text-[11px] text-[var(--muted)]">{label}</MenuGroupLabel>{children}</MenuGroup>
  </>
}

export { Menu, MenuContent, MenuItem, MenuTrigger }
export { createMenuController } from '@ui-sdk/react/menu'
