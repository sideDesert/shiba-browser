import { SegmentedControl, SegmentedControlItem } from '../../components/ui/segmented-control'
import { useTheme } from './theme'
import './theme-picker.css'

export function ThemePicker({ preview = false }: { preview?: boolean }) {
  const { theme, selectTheme } = useTheme()
  return <SegmentedControl aria-label={preview ? 'Desktop theme' : 'Theme'} value={theme} variant={preview ? 'preview' : 'regular'}
    onValueChange={value => { if (value === 'system' || value === 'light' || value === 'dark') selectTheme(value) }}>
    {(['system', 'light', 'dark'] as const).map(value => <SegmentedControlItem key={value} value={value}>
      {preview && <span className="settings-theme-sample" data-theme-sample={value} aria-hidden="true"><span /></span>}
      <span className="capitalize">{value}</span>
    </SegmentedControlItem>)}
  </SegmentedControl>
}
