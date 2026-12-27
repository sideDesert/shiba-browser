import { scenarios } from './scenario'
import { View, check } from './feedback'

export default { title: 'SHIBA II/Shared/SkeletonBlock' }

const sample = scenarios(View, check, 'SkeletonBlock')
export const Loading = sample('Loading')
export const Loaded = sample('Loaded')
