import { scenarios } from './scenario'
import { View, check } from './navigation'

export default { title: 'SHIBA II/Shared/TabsTab' }

const sample = scenarios(View, check, 'TabsTab')
export const First = sample('First')
export const Middle = sample('Middle')
export const Last = sample('Last')
