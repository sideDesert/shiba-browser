import { scenarios } from './scenario'
import { View, check } from './press'

export default { title: 'SHIBA II/Shared/AnalogSlider' }

const sample = scenarios(View, check, 'AnalogSlider')
export const Minimum = sample('Minimum')
export const Middle = sample('Middle')
export const Maximum = sample('Maximum')
export const Disabled = sample('Disabled')
