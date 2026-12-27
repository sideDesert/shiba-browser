import { scenarios } from './scenario'
import { View, check } from './navigation'

export default { title: 'SHIBA II/Shared/DialogTitle' }

const sample = scenarios(View, check, 'DialogTitle')
export const Closed = sample('Closed')
export const Open = sample('Open')
export const Overflow = sample('Overflow')
