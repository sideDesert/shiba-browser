import { scenarios } from './scenario'
import { View, check } from './feedback'

export default { title: 'SHIBA II/Shared/MessageLog' }

const sample = scenarios(View, check, 'MessageLog')
export const Empty = sample('Empty')
export const Populated = sample('Populated')
