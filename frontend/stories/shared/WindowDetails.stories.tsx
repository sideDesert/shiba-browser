import { scenarios } from './scenario'
import { View, check } from './desktop'

export default { title: 'SHIBA II/Shared/WindowDetails' }

const sample = scenarios(View, check, 'WindowDetails')
export const Short = sample('Short', { text: 'SHIBA FM' })
export const Overflow = sample('Overflow', {
  text: 'LIVE FROM TOKYO • LATE NIGHT RADIO • LIVE FROM TOKYO • LATE NIGHT RADIO • LIVE FROM TOKYO • LATE NIGHT RADIO • LIVE FROM TOKYO • LATE NIGHT RADIO • LIVE FROM TOKYO • LATE NIGHT RADIO • ',
})
