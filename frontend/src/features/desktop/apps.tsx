import { ChatRoundDotsIcon, ClapperboardIcon, FolderWithFilesIcon, UsersGroupRoundedIcon, SettingsIcon } from '@solar-icons/react/linear'
import { ChatRoundDotsIcon as ChatFilled, ClapperboardIcon as CinemaFilled, FolderWithFilesIcon as RoomsFilled, UsersGroupRoundedIcon as FriendsFilled, SettingsIcon as SettingsFilled } from '@solar-icons/react/bold'

export const apps = {
  chat: { name: 'Chat', icon: ChatRoundDotsIcon, filled: ChatFilled },
  browser: { name: 'Cinema', icon: ClapperboardIcon, filled: CinemaFilled },
  rooms: { name: 'Rooms', icon: FolderWithFilesIcon, filled: RoomsFilled },
  friends: { name: 'Friends', icon: UsersGroupRoundedIcon, filled: FriendsFilled },
  settings: { name: 'Settings', icon: SettingsIcon, filled: SettingsFilled },
}
export type AppId = keyof typeof apps
export const appIds = Object.keys(apps) as AppId[]
export const shortcutAppIds = ['rooms', 'chat', 'browser', 'friends', 'settings'] as const satisfies readonly AppId[]

export function AppIcon({ id, badgeCount = 0 }: { id: AppId; badgeCount?: number }) {
  const Icon = apps[id].icon
  return <span className="desk-icon relative inline-grid place-items-center w-[30px] h-[30px] [flex:0_0_auto] rounded-[var(--room-radius)]
        [border:1px_solid_#2415281a] [background-image:linear-gradient(155deg,#ffffff1c,transparent_55%,#25142108)]
        shadow-[inset_0_2px_5px_#ffffff38,inset_0_-2px_5px_#25142116,0_2px_4px_#25142132] [color:#382b36] [background-color:#e5b077]
        [&[data-app='chat']]:[background-color:#c9b3d5] [&[data-app='chat']]:[color:#412c50]
        [&[data-app='browser']]:[background-color:#a7c6cc] [&[data-app='browser']]:[color:#263e4a]
        [&[data-app='settings']]:[background-color:#cbc5c3] [&[data-app='settings']]:[color:#3f373c]" data-app={id} aria-hidden="true">
    <Icon size={20} />
    {badgeCount > 0 && <span className="desk-icon-badge pointer-events-none absolute -end-1 -top-1 grid h-4 min-w-4 place-items-center
        rounded-(--radius-full) bg-(--app-icon-badge-background) px-1 text-[10px] leading-none font-semibold text-(--app-icon-badge-text) tabular-nums ring-1 ring-(--workbench)">
      {badgeCount > 99 ? '99+' : badgeCount}
    </span>}
  </span>
}
