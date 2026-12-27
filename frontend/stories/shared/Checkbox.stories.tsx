import { scenarios } from './scenario'
import { View, check } from './press'

export default { title: 'SHIBA II/Shared/Checkbox' }

const sample = scenarios(View, check, 'Checkbox')
export const Unchecked = sample('Unchecked')
export const Checked = sample('Checked')
export const Disabled = sample('Disabled')
export const Row = sample('Row')
