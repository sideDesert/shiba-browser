import { scenarios } from './scenario'
import { View, check } from './navigation'

export default { title: 'SHIBA II/Shared/OsTooltip' }

const sample = scenarios(View, check, 'OsTooltip')
export const Hidden = sample('Hidden')
export const Hover = sample('Hover')
export const Focus = sample('Focus')
export const Edge = sample('Edge')
