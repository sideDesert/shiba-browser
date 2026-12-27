import { scenarios } from './scenario'
import { View, check } from './navigation'

export default { title: 'SHIBA II/Shared/DialogContent' }

const sample = scenarios(View, check, 'DialogContent')
export const Closed = sample('Closed')
export const Open = sample('Open')
export const Overflow = sample('Overflow')
