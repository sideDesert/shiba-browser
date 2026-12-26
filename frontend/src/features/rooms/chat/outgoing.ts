import type { LiveMessage, Mention } from '../room-contracts'

export type Composer = {
  draft: string
  reply?: LiveMessage
  mentions: Mention[]
  delivery: 'idle' | 'sending' | { error: string }
}

const encoder = new TextEncoder()
const byteLimit = 4000

const imageBytes = '[image:]'.length + 36

export function validateDraft({ draft, delivery }: Composer, hasImage = false) {
  const content = draft.trim()
  const limit = hasImage ? byteLimit - imageBytes - 1 : byteLimit
  const maxUtf8Bytes = content.length * 3
  const tooLong = content.length > limit ||
    (maxUtf8Bytes > limit && encoder.encode(content).byteLength > limit)
  return { content, tooLong, canSend: (!!content || hasImage) && !tooLong && delivery !== 'sending' }
}

export function prepareMessage(state: Composer, hasImage = false) {
  const { content, canSend } = validateDraft(state, hasImage)
  if (!canSend) return
  const { draft, reply, mentions } = state
  const trim = draft.length - draft.trimStart().length
  return {
    content,
    context: {
      replyToId: reply && reply.id,
      mentions: mentions.length ? mentions.map(m => ({ ...m, start: m.start - trim })) : undefined,
    },
    acknowledge(current: Composer): Partial<Composer> {
      return {
        ...(current.draft === draft && current.mentions === mentions ? { draft: '', mentions: [] } : {}),
        ...(current.reply === reply ? { reply: undefined } : {}),
        delivery: 'idle',
      }
    },
  }
}
