import { scenarios } from './scenario'
import { View, check } from './press'

export default { title: 'SHIBA II/Shared/Button' }

const sample = scenarios(View, check, 'Button')
export const Default = sample('Default')
export const Latch = sample('Latch')
export const Display = sample('Display')
export const Hardware = sample('Hardware')
export const Row = sample('Row')
export const Instrument = sample('Instrument')
export const Settings = sample('Settings')
export const Video = sample('Video')
export const VideoTile = sample('VideoTile')
export const Danger = sample('Danger')
export const Focused = sample('Focused')
export const Disabled = sample('Disabled')
export const Busy = sample('Busy')
