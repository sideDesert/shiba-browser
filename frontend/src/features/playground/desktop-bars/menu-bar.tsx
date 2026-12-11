import { BrandMark } from '../../../components/ui/brand-mark'
import { MenuBar as AppMenuBar, MenuItem, MenuItemGroup, MenuSection } from '../../../components/ui/menu'
import { CloseSquareIcon, MaximizeSquareIcon, MinusSquareIcon } from '@solar-icons/react/linear'
import { appIds, apps } from '../../desktop/apps'
import type { DesktopBarProps } from '../../desktop/bars'

export function MenuBar({ windows }: DesktopBarProps) {
  const active = windows.windows.find(item => item.id === windows.active)
  return <header className="relative z-10 flex h-9 items-center gap-1 border-b border-[var(--rim)] bg-[var(--bar-fill)] px-2 text-[var(--text)] sm:px-3">
    <div className="me-1 flex items-center gap-1.5 border-e border-[var(--rim)] pe-3">
      <BrandMark size={22} />
      <h1 className="text-sm font-bold tracking-tight">Shiba</h1>
    </div>
    <AppMenuBar label="Desktop commands">
      <MenuSection label="Apps">
          {appIds.map(id => {
            const Icon = id === windows.active ? apps[id].filled : apps[id].icon
            return <MenuItem key={id} value={id} onSelect={() => windows.open(id)}>
              <Icon size={16} aria-hidden="true" />{apps[id].name}
            </MenuItem>
          })}
      </MenuSection>
      <MenuSection label="Window">
          <MenuItem value="minimize" disabled={!active} onSelect={() => { if (active) windows.minimize(active.id) }}>
            <MinusSquareIcon size={15} aria-hidden="true" />Minimize
          </MenuItem>
          <MenuItem value="maximize" disabled={!active} onSelect={() => { if (active) windows.maximize(active.id) }}>
            <MaximizeSquareIcon size={15} aria-hidden="true" />{active && active.maximized ? 'Restore size' : 'Maximize'}
          </MenuItem>
          <MenuItem value="close" disabled={!active} onSelect={() => { if (active) windows.close(active.id) }}>
            <CloseSquareIcon size={15} aria-hidden="true" />Close window
          </MenuItem>
          {windows.windows.length > 0 && <MenuItemGroup label="Open windows">
              {windows.windows.map(item => <MenuItem key={item.id} value={item.id} onSelect={() => windows.open(item.id)}>
                {apps[item.id].name}
                {item.minimized && <small className="ms-auto text-[10px] text-[var(--muted)]">Minimized</small>}
              </MenuItem>)}
          </MenuItemGroup>}
      </MenuSection>
    </AppMenuBar>
    <span className="ms-auto flex items-center gap-1.5 pe-1 text-xs text-[var(--muted)]" aria-live="polite">
      {active && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {active ? apps[active.id].name : 'Desktop'}
    </span>
  </header>
}
