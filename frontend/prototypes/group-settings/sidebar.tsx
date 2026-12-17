import { useState } from 'react'
import { AltArrowLeftIcon } from '@solar-icons/react/linear/alt-arrow-left'
import { AltArrowRightIcon } from '@solar-icons/react/linear/alt-arrow-right'
import { GalleryIcon } from '@solar-icons/react/linear/gallery'
import { Button } from '../../src/components/ui/button'
import { Appearance, GroupIdentity, HostCard, ManageActions, Roster, type SettingsProps } from './sections'

export function Sidebar({ settings }: { settings: SettingsProps }) {
  const [appearance, setAppearance] = useState(false)
  return <>
    <div className="settings-scroll sidebar-content">
      <GroupIdentity settings={settings} />
      {appearance ? <section className="sidebar-appearance">
        <Button variant="ghost" onClick={() => setAppearance(false)}>
          <AltArrowLeftIcon size={16} aria-hidden="true" />Back to members
        </Button>
        <Appearance settings={settings} />
        {settings.isHost && <Button onClick={() => settings.request({ kind: 'name' })}>Rename group</Button>}
      </section> : <>
        <HostCard settings={settings} />
        <Roster settings={settings} />
        <Button variant="ghost" className="appearance-link" onClick={() => setAppearance(true)}>
          <GalleryIcon size={17} aria-hidden="true" />Appearance<AltArrowRightIcon size={16} aria-hidden="true" />
        </Button>
      </>}
    </div>
    <ManageActions settings={settings} />
  </>
}
