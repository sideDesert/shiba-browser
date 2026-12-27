import { scenarios } from './scenario'
import { View, check } from './navigation'

export default { title: 'SHIBA II/Shared/TabsList' }

const sample = scenarios(View, check, 'TabsList')
export const First = sample('First')
export const Middle = sample('Middle')
export const Last = sample('Last')
