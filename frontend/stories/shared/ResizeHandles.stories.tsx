import { scenarios } from './scenario'
import { View, check } from './desktop'

export default { title: 'SHIBA II/Shared/ResizeHandles' }

const sample = scenarios(View, check, 'ResizeHandles')
export const Active = sample('Active')
export const Inactive = sample('Inactive')
export const Maximized = sample('Maximized')
export const Hidden = sample('Hidden')
