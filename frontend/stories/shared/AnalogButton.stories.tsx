import { scenarios } from './scenario'
import { View, check } from './press'

export default { title: 'SHIBA II/Shared/AnalogButton' }

const sample = scenarios(View, check, 'AnalogButton')
export const Default = sample('Default')
export const Window = sample('Window')
export const Rail = sample('Rail')
export const RailWide = sample('RailWide')
export const Danger = sample('Danger')
export const Pressed = sample('Pressed')
export const Disabled = sample('Disabled')
export const Focused = sample('Focused')
