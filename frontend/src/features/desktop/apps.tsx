import { ChatRoundDotsIcon, ClapperboardIcon, FolderWithFilesIcon, SettingsIcon } from '@solar-icons/react/linear'
import { ChatRoundDotsIcon as ChatFilled, ClapperboardIcon as CinemaFilled, FolderWithFilesIcon as RoomsFilled, SettingsIcon as SettingsFilled } from '@solar-icons/react/bold'

export const apps = {
  chat: { name: 'Chat', icon: ChatRoundDotsIcon, filled: ChatFilled },
  browser: { name: 'Cinema', icon: ClapperboardIcon, filled: CinemaFilled },
  rooms: { name: 'Rooms', icon: FolderWithFilesIcon, filled: RoomsFilled },
  settings: { name: 'Settings', icon: SettingsIcon, filled: SettingsFilled },
}
export type AppId = keyof typeof apps
export const appIds = Object.keys(apps) as AppId[]
export const shortcutAppIds = ['rooms', 'chat', 'browser', 'settings'] as const satisfies readonly AppId[]

export function AppIcon({ id, selected = false }: { id: AppId; selected?: boolean }) {
  const Icon = selected ? apps[id].filled : apps[id].icon
  return <span className="desk-icon inline-grid place-items-center w-[30px] h-[30px] [flex:0_0_auto] rounded-[var(--room-radius)]
        [border:1px_solid_#24152833] [color:#382b36] [background:#e5b077]
        [&[data-app='chat']]:[background:#c9b3d5] [&[data-app='chat']]:[color:#412c50]
        [&[data-app='browser']]:[background:#a7c6cc] [&[data-app='browser']]:[color:#263e4a]
        [&[data-app='settings']]:[background:#cbc5c3] [&[data-app='settings']]:[color:#3f373c]" data-app={id} aria-hidden="true"><Icon size={20} /></span>
}
