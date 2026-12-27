import { scenarios } from './scenario'
import { View, check } from './press'

export default { title: 'SHIBA II/Shared/Key' }

const sample = scenarios(View, check, 'Key')
export const Regular = sample('Regular')
export const Compact = sample('Compact')
export const Icon = sample('Icon')
export const Screening = sample('Screening')
export const Primary = sample('Primary')
export const Focused = sample('Focused')
export const Disabled = sample('Disabled')
export const Busy = sample('Busy')
