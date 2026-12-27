import { scenarios } from './scenario'
import { View, check } from './feedback'

export default { title: 'SHIBA II/Shared/CountBadge' }

const sample = scenarios(View, check, 'CountBadge')
export const Zero = sample('Zero', { count: 0 })
export const Single = sample('Single', { count: 1 })
export const Large = sample('Large', { count: 141 })
