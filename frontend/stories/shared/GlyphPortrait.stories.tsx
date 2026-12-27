import { scenarios } from './scenario'
import { View, check } from './glyphs'

export default { title: 'SHIBA II/Shared/GlyphPortrait' }

const sample = scenarios(View, check, 'GlyphPortrait')
export const Missing = sample('Missing')
export const Loaded = sample('Loaded')
export const Failed = sample('Failed')
export const Small = sample('Small')
