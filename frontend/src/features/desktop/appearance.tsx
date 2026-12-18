import { toast } from '../../components/ui/toast'
import { soundLabels, useSound, useSoundPreference } from '../../shared/audio/use-sound'
import { IconTooltipButton } from '../../components/ui/icon-tooltip-button'
import { Checkbox } from '../../components/ui/checkbox'
import { WindowContent, WindowHeader } from '../../components/ui/window'
import { ImageChoice } from '../../components/ui/image-choice'
import { ThemePicker } from '../../shared/theme/theme-picker'
import { useId, useState } from 'react'
import { SectionLayout } from '../../components/ui/section-layout'
import { GalleryIcon, PaletteIcon, PlayIcon, UserCircleIcon, VolumeLoudIcon } from '@solar-icons/react/linear'
import { AccountSettings } from './account-settings'
import './appearance.css'

export const wallpapers = { hillside: 'Hillside', harbor: 'Harbor', 'rain-garden': 'Rain garden' }
export type Wallpaper = keyof typeof wallpapers

const sections = [
  { label: 'Appearance', icon: PaletteIcon },
  { label: 'Wallpaper', icon: GalleryIcon },
  { label: 'Sounds', icon: VolumeLoudIcon },
  { label: 'Account', icon: UserCircleIcon },
] as const

type Props = {
  wallpaper: Wallpaper
  selectWallpaper: (next: Wallpaper) => void
  preview: boolean
}

export function Appearance({ wallpaper, selectWallpaper, preview }: Props) {
  const [section, setSection] = useState<(typeof sections)[number]['label']>('Appearance')
  const heading = useId()

  const items = sections.filter(entry => !preview || entry.label !== 'Account').map(({ label, icon: Icon }) => ({
    value: label, icon: <Icon size={16} aria-hidden="true" />,
  }))
  return <SectionLayout label="Settings sections" items={items} value={section} onSelect={setSection} headingId={heading}>
    <WindowHeader><h2 id={heading}>{section}</h2></WindowHeader>
    <WindowContent>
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
      {section === 'Sounds' && <SoundSettings />}
      {section === 'Account' && !preview && <AccountSettings />}
    </WindowContent>
  </SectionLayout>
}

function SoundSettings() {
  const [enabled, setEnabled] = useSoundPreference('all')
  const playSound = useSound('preview')
  return <div className="grid gap-1 text-xs">
    <Checkbox className="min-h-8 pointer-coarse:min-h-11" checked={enabled} onCheckedChange={value => setEnabled(value === true)}>Notification sounds</Checkbox>
    <div className="grid ps-5">
      {(Object.keys(soundLabels) as Array<keyof typeof soundLabels>).map(event =>
        <SoundOption key={event} event={event} disabled={!enabled} preview={() => playSound(event).catch(() => toast.error('Couldn’t play sound. Try again.'))} />)}
    </div>
  </div>
}

function SoundOption({ event, disabled, preview }: { event: keyof typeof soundLabels; disabled: boolean; preview: () => void }) {
  const [enabled, setEnabled] = useSoundPreference(event)
  return <div className="flex items-stretch gap-2">
    <Checkbox className="flex-1 min-h-8 pointer-coarse:min-h-11" checked={enabled} disabled={disabled} onCheckedChange={value => setEnabled(value === true)}>
      {soundLabels[event]}
    </Checkbox>
    <IconTooltipButton className="self-center pointer-coarse:min-h-11 pointer-coarse:min-w-11" aria-label={'Play ' + soundLabels[event].toLowerCase() + ' sound'}
      disabled={disabled || !enabled} onClick={preview}><PlayIcon size={14} aria-hidden="true" /></IconTooltipButton>
  </div>
}
