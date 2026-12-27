import { scenarios } from './scenario'
import { View, check } from './glyphs'

export default { title: 'SHIBA II/Shared/GlyphMarquee' }

const sample = scenarios(View, check, 'GlyphMarquee')
export const Short = sample('Short', { text: 'SHIBA FM' })
export const Overflow = sample('Overflow', {
  text: 'LIVE FROM TOKYO • LATE NIGHT RADIO • LIVE FROM TOKYO • LATE NIGHT RADIO • LIVE FROM TOKYO • LATE NIGHT RADIO • LIVE FROM TOKYO • LATE NIGHT RADIO • LIVE FROM TOKYO • LATE NIGHT RADIO • ',
})
export const Peak = sample('Peak', { text: 'SHIBA FM' })
export const Fine = sample('Fine', { text: 'SHIBA FM' })
export const Large = sample('Large', { text: 'SHIBA FM' })
export const Fallback = sample('Fallback', { text: 'ラジオ' })
