import { scenarios } from './scenario'
import { View, check } from './desktop'

export default { title: 'SHIBA II/Shared/Window' }

const sample = scenarios(View, check, 'Window')
export const Active = sample('Active')
export const Inactive = sample('Inactive')
export const Maximized = sample('Maximized')
export const Hidden = sample('Hidden')
