import { scenarios } from './scenario'
import { View, check } from './feedback'

export default { title: 'SHIBA II/Shared/Skeleton' }

const sample = scenarios(View, check, 'Skeleton')
export const Loading = sample('Loading')
export const Loaded = sample('Loaded')
