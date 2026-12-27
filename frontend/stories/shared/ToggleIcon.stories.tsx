import { scenarios } from './scenario'
import { View, check } from './press'

export default { title: 'SHIBA II/Shared/ToggleIcon' }

const sample = scenarios(View, check, 'ToggleIcon')
export const Released = sample('Released')
export const Pressed = sample('Pressed')
export const Disabled = sample('Disabled')
export const Focused = sample('Focused')
