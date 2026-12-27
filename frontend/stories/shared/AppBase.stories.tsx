import { scenarios } from './scenario'
import { View, check } from './desktop'

export default { title: 'SHIBA II/Shared/AppBase' }

const sample = scenarios(View, check, 'AppBase')
export const Closed = sample('Closed')
export const Running = sample('Running')
export const Active = sample('Active')
export const Minimized = sample('Minimized')
