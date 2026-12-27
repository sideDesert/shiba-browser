import { scenarios } from './scenario'
import { View, check } from './desktop'

export default { title: 'SHIBA II/Shared/TitleBar' }

const sample = scenarios(View, check, 'TitleBar')
export const Active = sample('Active')
export const Inactive = sample('Inactive')
export const Maximized = sample('Maximized')
export const Hidden = sample('Hidden')
