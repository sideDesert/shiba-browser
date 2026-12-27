import { scenarios } from './scenario'
import { View, check } from './desktop'

export default { title: 'SHIBA II/Shared/WindowAction' }

const sample = scenarios(View, check, 'WindowAction')
export const Released = sample('Released')
export const Pressed = sample('Pressed')
