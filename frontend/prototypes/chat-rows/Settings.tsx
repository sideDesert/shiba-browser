import { useLayoutEffect, useState } from 'react'
import { ChatSettingsDialog } from '../../src/features/rooms/chat/chat-settings-dialog'
import { ChatWallpaperPicker, useChatWallpaper } from '../../src/features/rooms/chat/chat-wallpaper'
import { GroupSettingsOverview, GroupMemberRow } from '../../src/features/rooms/group-settings-layout'
import { GroupAppearance } from '../../src/features/rooms/group-appearance'
import { Avatar } from '../../src/components/ui/avatar'

export function Settings({conversation, trigger, log}: {conversation: number; trigger: HTMLButtonElement; log: HTMLElement}) {
  const [open, setOpen] = useState(false)
  const [background, setBackground] = useState(false)
  const wallpaper = useChatWallpaper('row-demo-' + conversation, 'playground')
  const group = conversation === 0
  const overview = group && !background
  useLayoutEffect(() => {
    log.style.backgroundImage = wallpaper.image === 'none' ? 'none' : 'linear-gradient(#f6f7ecc4,#f6f7ecc4), ' + wallpaper.image
  }, [log, wallpaper.image])
  useLayoutEffect(() => {
    trigger.onclick = () => { setBackground(false); setOpen(true) }
    return () => { trigger.onclick = null }
  }, [trigger])
  return <ChatSettingsDialog title={overview ? 'Group settings' : 'Chat background'} open={open}
    onOpenChange={setOpen} trigger={{current:trigger}} compactGroup={overview}
    onBack={group && background ? () => setBackground(false) : undefined}>
    {overview ? <div className="group-settings-layout"><div className="group-settings-body">
      <GroupSettingsOverview name={<><div className="group-settings-heading"><h3>Film club</h3></div><p>4 members</p></>}
        appearance={<GroupAppearance avatar={<Avatar name="Film club" group src="/assets/brand/shiba-mark.webp"/>}
          background={{image:wallpaper.image, open:()=>setBackground(true)}} onInvalidFile={()=>{}}/>}/>
      <div className="group-members-heading"><h3>Members</h3></div>
      <ul className="group-member-list">{['Aya','Mika','Ren','You'].map(name=>
        <GroupMemberRow key={name} person={{name,role:name==='Aya'?'master':'member'}}/>)}</ul>
    </div></div> : <ChatWallpaperPicker wallpaper={wallpaper}/>}
  </ChatSettingsDialog>
}
