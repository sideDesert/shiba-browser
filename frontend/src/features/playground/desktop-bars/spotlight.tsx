import { BrandMark } from '../../../components/ui/brand-mark'
import { CommandPalette } from '../../../components/ui/command-palette'
import { AppIcon, appIds, apps } from '../../desktop/apps'
import type { DesktopBarProps } from '../../desktop/bars'

export function Spotlight({ windows }: DesktopBarProps) {
  return <header className="relative z-10 flex h-12 items-center justify-center px-3">
    <CommandPalette title="Search apps" searchLabel="Find an app" emptyMessage="No matching apps" shortcut="mod+k" icon={<BrandMark size={19} />}
      items={appIds.map(id => {
        const running = windows.windows.find(item => item.id === id)
        const active = id === windows.active
        return { value: id, label: apps[id].name, icon: <AppIcon id={id} selected={active} />,
          detail: active ? 'Active' : running && (running.minimized ? 'Minimized' : 'Open'), onSelect: () => windows.open(id) }
      })} />
  </header>
}
