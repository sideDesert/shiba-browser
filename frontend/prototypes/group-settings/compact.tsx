import { PenIcon } from '@solar-icons/react/linear/pen'
import { Button } from '../../src/components/ui/button'
import { Appearance, GroupIdentity, ManageActions, Roster, type SettingsProps } from './sections'

export function Compact({ settings }: { settings: SettingsProps }) {
  return <>
    <div className="settings-scroll compact-content">
      <div className="compact-overview">
        <div className="compact-name">
          <GroupIdentity settings={settings} showPhoto={false} />
          {settings.isHost && <Button variant="ghost" iconOnly aria-label="Rename group"
            onClick={() => settings.request({ kind: 'name' })}><PenIcon size={16} aria-hidden="true" /></Button>}
        </div>
        <Appearance settings={settings} />
      </div>
      <Roster settings={settings} hostInList rowActions />
    </div>
    <ManageActions settings={settings} />
  </>
}
