import { scenarios } from './scenario'
import { View, check } from './glyphs'

export default { title: 'SHIBA II/Shared/GlyphImage' }

const sample = scenarios(View, check, 'GlyphImage')
export const Missing = sample('Missing')
export const Loaded = sample('Loaded')
export const Failed = sample('Failed')
export const Thumbnail = sample('Thumbnail')
export const Fit = sample('Fit')
export const Fill = sample('Fill')
