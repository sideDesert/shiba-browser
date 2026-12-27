import { scenarios } from './scenario'
import { View, check } from './feedback'

export default { title: 'SHIBA II/Shared/Feedback' }

const sample = scenarios(View, check, 'Feedback')
export const Loading = sample('Loading')
export const Error = sample('Error')
export const Success = sample('Success')
