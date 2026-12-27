import { scenarios } from './scenario'
import { View, check } from './fields'

export default { title: 'SHIBA II/Shared/PictureFile' }

const sample = scenarios(View, check, 'PictureFile')
export const Empty = sample('Empty')
export const Valid = sample('Valid')
export const Cancelled = sample('Cancelled')
export const Rejected = sample('Rejected')
export const Busy = sample('Busy')
export const Reselected = sample('Reselected')
