import { isLetter, isNumeric } from 'unicode-segmenter/general'
import type { GroupMember, Mention } from '../room-contracts'

export function mentionTerm(draft: string, caret: number) {
  if (caret < 0) return
  const prefix = draft.slice(0, caret)
  const start = prefix.lastIndexOf('@')
  if (start < 0 || (start > 0 && prefix[start - 1].trim())) return
  const term = prefix.slice(start + 1)
  return term.includes('\n') ? undefined : term
}

export function mentionOptions(members: GroupMember[], term: string, ownId?: string) {
  const prefix = term.toLowerCase()
  const options: GroupMember[] = []
  for (const person of members) {
    if (person.id === ownId || (prefix && !person.name.toLowerCase().startsWith(prefix))) continue
    options.push(person)
    if (options.length === 8) break
  }
  return options
}

export function moveMentions(previous: string, next: string, mentions: Mention[]) {
  if (!mentions.length || previous === next) return mentions
  let start = 0
  while (start < previous.length && previous[start] === next[start]) start++
  let end = previous.length
  const delta = next.length - previous.length
  while (end > start && end + delta > start && previous[end - 1] === next[end + delta - 1]) end--
  return mentions.flatMap(m => {
    if (m.start + m.name.length + 1 <= start) return [m]
    if (m.start >= end) return [{ ...m, start: m.start + delta }]
    return []
  }).filter(m => {
    if (m.start > 0 && next[m.start - 1].trim()) return false
    const end = m.start + m.name.length + 1
    const code = next.charCodeAt(end)
    return end >= next.length || (next[end] !== '_' && !isLetter(code) && !isNumeric(code))
  })
}
