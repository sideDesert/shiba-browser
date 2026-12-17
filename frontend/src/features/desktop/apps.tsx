import { ChatRoundDotsIcon, ClapperboardIcon, FolderWithFilesIcon, UsersGroupRoundedIcon, SettingsIcon } from '@solar-icons/react/linear'
import * as Duotone from '@solar-icons/react/line-duotone'

export const apps = {
  chat: { name: 'Chat', icon: ChatRoundDotsIcon, selectedIcon: Duotone.ChatRoundDotsIcon },
  browser: { name: 'Cinema', icon: ClapperboardIcon, selectedIcon: Duotone.ClapperboardIcon },
  rooms: { name: 'Rooms', icon: FolderWithFilesIcon, selectedIcon: Duotone.FolderWithFilesIcon },
  friends: { name: 'Friends', icon: UsersGroupRoundedIcon, selectedIcon: Duotone.UsersGroupRoundedIcon },
  settings: { name: 'Settings', icon: SettingsIcon, selectedIcon: Duotone.SettingsIcon },
}
export type AppId = keyof typeof apps
export const appIds = Object.keys(apps) as AppId[]
export const shortcutAppIds = ['rooms', 'chat', 'browser', 'friends', 'settings'] as const satisfies readonly AppId[]

export function AppIcon({ id, selected = false, badgeCount = 0 }: { id: AppId; selected?: boolean; badgeCount?: number }) {
  const Icon = selected ? apps[id].selectedIcon : apps[id].icon
  return <span className="desk-icon relative inline-grid place-items-center w-[30px] h-[30px] [flex:0_0_auto] rounded-md
        [border:1px_solid_var(--app-icon-default-border)] [background-image:linear-gradient(155deg,var(--app-icon-default-highlight),transparent_55%,var(--app-icon-default-shade))]
        shadow-[inset_0_2px_5px_var(--app-icon-default-inner-highlight),inset_0_-2px_5px_var(--app-icon-default-inner-shadow),0_2px_4px_var(--app-icon-default-shadow)] [color:var(--app-icon-default-text)] [background-color:var(--app-icon-default-background)]
        [&[data-app='chat']]:[background-color:var(--app-icon-chat-background)] [&[data-app='chat']]:[color:var(--app-icon-chat-text)]
        [&[data-app='browser']]:[background-color:var(--app-icon-browser-background)] [&[data-app='browser']]:[color:var(--app-icon-browser-text)]
        [&[data-app='settings']]:[background-color:var(--app-icon-settings-background)] [&[data-app='settings']]:[color:var(--app-icon-settings-text)]" data-app={id} aria-hidden="true">
    <Icon size={20} />
    {badgeCount > 0 && <span className="desk-icon-badge pointer-events-none absolute -end-1 -top-1 grid h-4 min-w-4 place-items-center
        rounded-(--radius-full) bg-(--app-icon-badge-background) px-1 text-[10px] leading-none font-semibold text-(--app-icon-badge-text) tabular-nums">
      {badgeCount > 99 ? '99+' : badgeCount}
    </span>}
  </span>
}
