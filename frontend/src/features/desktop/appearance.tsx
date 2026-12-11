import { ImageChoice } from '../../components/ui/image-choice'
import { ThemePicker } from '../../shared/theme/theme-picker'
import { useId, useState } from 'react'
import { SectionLayout } from '../../components/ui/section-layout'
import { GalleryIcon, PaletteIcon, UserCircleIcon } from '@solar-icons/react/linear'
import { GalleryIcon as GallerySelected, PaletteIcon as PaletteSelected, UserCircleIcon as UserSelected } from '@solar-icons/react/bold'
import { AccountSettings } from './account-settings'
import './appearance.css'

export const wallpapers = { hillside: 'Hillside', harbor: 'Harbor', 'rain-garden': 'Rain garden' }
export type Wallpaper = keyof typeof wallpapers

const sections = [
  { label: 'Appearance', icon: PaletteIcon, selected: PaletteSelected },
  { label: 'Wallpaper', icon: GalleryIcon, selected: GallerySelected },
  { label: 'Account', icon: UserCircleIcon, selected: UserSelected },
] as const

type Props = {
  wallpaper: Wallpaper
  selectWallpaper: (next: Wallpaper) => void
  preview: boolean
}

export function Appearance({ wallpaper, selectWallpaper, preview }: Props) {
  const [section, setSection] = useState<(typeof sections)[number]['label']>('Appearance')
  const heading = useId()

  const items = sections.filter(entry => !preview || entry.label !== 'Account').map(({ label, icon: Icon, selected }) => {
    const SectionIcon = section === label ? selected : Icon
    return { value: label, icon: <SectionIcon size={16} aria-hidden="true" /> }
  })
  return <SectionLayout label="Settings sections" items={items} value={section} onSelect={setSection} headingId={heading}>
    <h2 id={heading}>{section}</h2>
    {section === 'Appearance' && <fieldset className="settings-theme">
      <legend>Theme</legend>
      <ThemePicker preview />
    </fieldset>}
    {section === 'Wallpaper' && <>
      <div className="settings-wallpaper-preview" aria-hidden="true" style={{ backgroundImage: 'var(--wall-' + wallpaper + ')' }} />
      <div className="settings-wallpapers" role="group" aria-label="Desktop wallpaper">
        {(Object.keys(wallpapers) as Wallpaper[]).map(key =>
          <ImageChoice key={key} label={wallpapers[key]} backgroundImage={'var(--wall-' + key + ')'}
            selected={wallpaper === key} onClick={() => selectWallpaper(key)} />)}
      </div>
    </>}
    {section === 'Account' && !preview && <AccountSettings />}
  </SectionLayout>
}
