import { useId, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { GalleryIcon, PaletteIcon, UserCircleIcon } from '@solar-icons/react/linear'
import { SegmentedControl, SegmentedControlItem } from '../../shared/ui/segmented-control'
import { useTheme } from '../../shared/theme/theme'
import { AccountSettings } from './account-settings'
import './appearance.css'

export const wallpapers = { hillside: 'Hillside', harbor: 'Harbor', 'rain-garden': 'Rain garden' }
export type Wallpaper = keyof typeof wallpapers

const sections = [
  { label: 'Appearance', icon: PaletteIcon },
  { label: 'Wallpaper', icon: GalleryIcon },
  { label: 'Account', icon: UserCircleIcon },
] as const

type Props = {
  wallpaper: Wallpaper
  selectWallpaper: (next: Wallpaper) => void
  preview: boolean
}

export function Appearance({ wallpaper, selectWallpaper, preview }: Props) {
  const { theme, selectTheme } = useTheme()
  const [section, setSection] = useState<(typeof sections)[number]['label']>('Appearance')
  const heading = useId()

  return <div className="settings-app">
    <div className="settings-layout">
      <nav className="settings-sidebar" aria-label="Settings sections">
        {sections.filter(entry => !preview || entry.label !== 'Account').map(({ label, icon: Icon }) => (
          <Button key={label} className="settings-nav" aria-current={section === label ? 'true' : undefined}
            onClick={() => setSection(label)}>
            <Icon size={16} aria-hidden="true" />{label}
          </Button>
        ))}
      </nav>
      <section key={section} className="settings-pane" aria-labelledby={heading}>
        <h2 id={heading}>{section}</h2>
        {section === 'Appearance' && <fieldset className="settings-theme">
          <legend>Theme</legend>
          <SegmentedControl aria-label="Desktop theme" value={theme} onValueChange={value => {
            if (value === 'light' || value === 'dark' || value === 'system') selectTheme(value)
          }} className="settings-themes">
            {(['system', 'light', 'dark'] as const).map(value =>
              <SegmentedControlItem key={value} value={value}>
                <span className="settings-theme-sample" data-theme-sample={value} aria-hidden="true"><span /></span>
                <span className="capitalize">{value}</span>
              </SegmentedControlItem>)}
          </SegmentedControl>
        </fieldset>}
        {section === 'Wallpaper' && <>
          <div className="settings-wallpaper-preview" aria-hidden="true" style={{ backgroundImage: 'var(--wall-' + wallpaper + ')' }} />
          <div className="settings-wallpapers" role="group" aria-label="Desktop wallpaper">
            {(Object.keys(wallpapers) as Wallpaper[]).map(key =>
              <Button key={key} className="settings-wallpaper" aria-pressed={wallpaper === key} onClick={() => selectWallpaper(key)}>
                <span aria-hidden="true" style={{ backgroundImage: 'var(--wall-' + key + ')' }} />
                {wallpapers[key]}
              </Button>)}
          </div>
        </>}
        {section === 'Account' && !preview && <AccountSettings />}
      </section>
    </div>
  </div>
}
