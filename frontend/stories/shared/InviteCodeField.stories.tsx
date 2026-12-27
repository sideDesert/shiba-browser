import { scenarios } from './scenario'
import { View, check } from './invite'

export default { title: 'SHIBA II/Shared/InviteCodeField' }

const sample = scenarios(View, check, 'InviteCodeField')
export const Short = sample('Short', { text: 'X9Q' })
export const Long = sample('Long', { text: 'SHIBA-9WMF-8F3A-12F7-0A4E' })
export const Copied = sample('Copied', { text: 'X9Q' })
export const Failed = sample('Failed', { text: 'X9Q' })
