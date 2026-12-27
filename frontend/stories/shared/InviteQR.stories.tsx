import { scenarios } from './scenario'
import { View, check } from './invite'

export default { title: 'SHIBA II/Shared/InviteQR' }

const sample = scenarios(View, check, 'InviteQR')
export const Short = sample('Short', { text: 'X9Q' })
export const Long = sample('Long', { text: 'SHIBA-9WMF-8F3A-12F7-0A4E' })
export const Changed = sample('Changed', { text: 'X9Q' })
export const Thumbnail = sample('Thumbnail', { text: 'X9Q' })
export const Preview = sample('Preview', { text: 'X9Q' })
