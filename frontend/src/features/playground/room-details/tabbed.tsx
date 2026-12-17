import { Tabs, TabsList, TabsPanel, TabsTab } from '../../../components/ui/tabs'
import { LinkIcon, UsersGroupRoundedIcon } from '@solar-icons/react/linear'
import { InviteOptions, RoomActions, RoomMembers, RoomName, type RoomPreview } from './shared'

export function Tabbed({ room }: { room: RoomPreview }) {
  return <>
    <header className="room-proto-masthead room-proto-tabbed-masthead">
      <div className="room-proto-cover room-proto-thumbnail" aria-hidden="true" />
      <RoomName room={room} showCount />
      <RoomActions room={room} />
    </header>
    <Tabs defaultValue="members" className="room-proto-tabs">
      <TabsList aria-label="Room details" className="room-proto-tab-list" onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopPropagation()
      }}>
        <TabsTab value="members" className="room-proto-tab"><UsersGroupRoundedIcon size={17} aria-hidden="true" />Members</TabsTab>
        <TabsTab value="invite" className="room-proto-tab"><LinkIcon size={17} aria-hidden="true" />Invite</TabsTab>
      </TabsList>
      <TabsPanel value="members" className="room-proto-tab-panel"><RoomMembers /></TabsPanel>
      <TabsPanel value="invite" className="room-proto-tab-panel">
        <div className="room-proto-tab-invite"><InviteOptions room={room} /></div>
      </TabsPanel>
    </Tabs>
  </>
}
