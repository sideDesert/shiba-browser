import { Tabs, TabsList, TabsPanel, TabsTab } from '../../src/components/ui/tabs'
import { GalleryIcon } from '@solar-icons/react/linear/gallery'
import { SettingsIcon } from '@solar-icons/react/linear/settings'
import { UsersGroupRoundedIcon } from '@solar-icons/react/linear/users-group-rounded'
import { Button } from '../../src/components/ui/button'
import { Appearance, GroupIdentity, ManageActions, Roster, type SettingsProps } from './sections'

export function Tabbed({ settings }: { settings: SettingsProps }) {
  return <div className="tabbed-content">
    <div className="tabbed-overview"><GroupIdentity settings={settings} host /></div>
    <Tabs defaultValue="members" className="settings-tabs">
      <TabsList aria-label="Group settings sections" onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopPropagation()
      }}>
        <TabsTab value="members"><UsersGroupRoundedIcon size={17} aria-hidden="true" />Members</TabsTab>
        <TabsTab value="appearance"><GalleryIcon size={17} aria-hidden="true" />Appearance</TabsTab>
        <TabsTab value="manage"><SettingsIcon size={17} aria-hidden="true" />Manage</TabsTab>
      </TabsList>
      <TabsPanel value="members" className="settings-scroll"><Roster settings={settings} hostInList /></TabsPanel>
      <TabsPanel value="appearance" className="settings-scroll">
        <Appearance settings={settings} />
        {settings.isHost && <Button onClick={() => settings.request({ kind: 'name' })}>Rename group</Button>}
      </TabsPanel>
      <TabsPanel value="manage" className="settings-scroll"><ManageActions settings={settings} detailed /></TabsPanel>
    </Tabs>
  </div>
}
