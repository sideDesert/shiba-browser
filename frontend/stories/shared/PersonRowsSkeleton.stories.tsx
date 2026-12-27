import { scenarios } from './scenario'
import { View, check } from './feedback'

export default { title: 'SHIBA II/Shared/PersonRowsSkeleton' }

const sample = scenarios(View, check, 'PersonRowsSkeleton')
export const Single = sample('Single', { count: 1 })
export const Multiple = sample('Multiple', { count: 4 })
export const Detailed = sample('Detailed', { count: 4 })
export const Loaded = sample('Loaded', { count: 4 })
