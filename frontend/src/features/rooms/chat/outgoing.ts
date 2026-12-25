import type { LiveMessage, Mention } from '../room-contracts'

export type Composer = {
  draft: string
  reply?: LiveMessage
  mentions: Mention[]
  delivery: 'idle' | 'sending' | { error: string }
}

const encoder = new TextEncoder()
const byteLimit = 4000

export function validateDraft({ draft, delivery }: Composer) {
  const content = draft.trim()
  const maxUtf8Bytes = content.length * 3
  const tooLong = content.length > byteLimit ||
    (maxUtf8Bytes > byteLimit && encoder.encode(content).byteLength > byteLimit)
  return { content, tooLong, canSend: !!content && !tooLong && delivery !== 'sending' }
}

export function prepareMessage(state: Composer) {
  const { content, canSend } = validateDraft(state)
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
