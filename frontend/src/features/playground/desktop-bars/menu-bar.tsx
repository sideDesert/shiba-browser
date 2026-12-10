import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/react/menu'
import { Menubar } from '@ui-sdk/react/menubar'
import { CloseSquareIcon, MaximizeSquareIcon, MinusSquareIcon } from '@solar-icons/react/linear'
import { appIds, apps } from '../../desktop/apps'
import type { DesktopBarProps } from '../../desktop/bars'

const trigger = 'min-h-7 border-0 bg-transparent px-2 text-xs font-medium text-[var(--text)] shadow-none hover:bg-[var(--chrome)] data-open:bg-[var(--chrome)]'
const panel = 'min-w-44 rounded-control-group border-[var(--rim)] bg-[var(--workbench)] [--surface-padding:--spacing(1)] [&_[data-slot=menu-item]]:rounded-inset text-xs text-[var(--text)] shadow-lg [--ui-muted:var(--chrome)]'
const separator = 'my-1 h-px bg-[var(--rim)]'

export function MenuBar({ windows }: DesktopBarProps) {
  const active = windows.windows.find(item => item.id === windows.active)
  return <header className="relative z-10 flex h-9 items-center gap-1 border-b border-[var(--rim)] bg-[var(--bar-fill)] px-2 text-[var(--text)] sm:px-3">
    <div className="me-1 flex items-center gap-1.5 border-e border-[var(--rim)] pe-3">
      <img src="/assets/brand/shiba-mark.webp" width="22" height="22" alt="" />
      <h1 className="text-sm font-bold tracking-tight">Shiba</h1>
    </div>
    <Menubar aria-label="Desktop commands" className="flex items-center gap-px border-0 bg-transparent p-0 shadow-none">
      <Menu>
        <MenuTrigger className={trigger}>Apps</MenuTrigger>
        <MenuContent className={panel}>
          {appIds.map(id => {
            const Icon = id === windows.active ? apps[id].filled : apps[id].icon
            return <MenuItem key={id} value={id} onSelect={() => windows.open(id)}>
              <Icon size={16} aria-hidden="true" />{apps[id].name}
            </MenuItem>
          })}
        </MenuContent>
      </Menu>
      <Menu>
        <MenuTrigger className={trigger}>Window</MenuTrigger>
        <MenuContent className={panel}>
          <MenuItem value="minimize" disabled={!active} onSelect={() => { if (active) windows.minimize(active.id) }}>
            <MinusSquareIcon size={15} aria-hidden="true" />Minimize
          </MenuItem>
          <MenuItem value="maximize" disabled={!active} onSelect={() => { if (active) windows.maximize(active.id) }}>
            <MaximizeSquareIcon size={15} aria-hidden="true" />{active && active.maximized ? 'Restore size' : 'Maximize'}
          </MenuItem>
          <MenuItem value="close" disabled={!active} onSelect={() => { if (active) windows.close(active.id) }}>
            <CloseSquareIcon size={15} aria-hidden="true" />Close window
          </MenuItem>
          {windows.windows.length > 0 && <>
            <MenuSeparator className={separator} />
            <MenuGroup>
              <MenuGroupLabel className="px-2 py-1 text-[11px] text-[var(--muted)]">Open windows</MenuGroupLabel>
              {windows.windows.map(item => <MenuItem key={item.id} value={item.id} onSelect={() => windows.open(item.id)}>
                {apps[item.id].name}
                {item.minimized && <small className="ms-auto text-[10px] text-[var(--muted)]">Minimized</small>}
              </MenuItem>)}
            </MenuGroup>
          </>}
        </MenuContent>
      </Menu>
    </Menubar>
    <span className="ms-auto flex items-center gap-1.5 pe-1 text-xs text-[var(--muted)]" aria-live="polite">
      {active && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {active ? apps[active.id].name : 'Desktop'}
    </span>
  </header>
}
