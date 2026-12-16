import type { Mention } from '../room-contracts'

// Textarea selections and string slices both use UTF-16 offsets.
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
  }).filter(m => !/[\p{L}\p{N}_]/u.test(next[m.start + m.name.length + 1] ?? '') &&
    (m.start === 0 || /\s/.test(next[m.start - 1])))
}
