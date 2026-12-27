import { scenarios } from './scenario'
import { View, check } from './fields'

export default { title: 'SHIBA II/Shared/GlyphInput' }

const sample = scenarios(View, check, 'GlyphInput')
export const Empty = sample('Empty', { text: '' })
export const Filled = sample('Filled', { text: 'Mira' })
export const Focused = sample('Focused', { text: '' })
export const Invalid = sample('Invalid', { text: '?' })
export const Disabled = sample('Disabled', { text: '' })
export const Long = sample('Long', { text: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' })
