import { z } from 'zod'

export const roomSchema = z.object({
  id: z.string(),
  name: z.string(),
  portrait: z.string().optional(),
  description: z.string().optional(),
  role: z.enum(['master', 'admin', 'member']).transform(role => role === 'master' ? 'admin' as const : role),
  memberCount: z.number().int().nonnegative().optional(),
  presenceUnavailable: z.boolean().optional(),
  screeningState: z.enum(['idle', 'call', 'screening']).optional(),
  screeningHostId: z.uuid().optional(),
  screeningViewers: z.number().int().nonnegative().optional(),
})
const inviteCodeCharacters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'
const inviteCode = z.string().min(1).max(64).refine(code =>
  Array.from(code).every(character => inviteCodeCharacters.includes(character)),
)
export const roomInvitations = z.array(z.object({
  id: z.uuid(), name: z.string(), from: z.string(), code: inviteCode, streaming: z.boolean(),
}))
const personSchema = z.object({ id: z.string(), name: z.string(), portrait: z.string().optional() })
export const roomMemberSchema = personSchema.extend({ role: roomSchema.shape.role.optional() })
export const addFriendsSchema = z.object({ added: z.number().int().nonnegative() })
export const contextSchema = z.object({
  replyToId: z.uuid().optional(),
  mentions: z.array(z.object({ userId: z.uuid(), name: z.string().min(1).max(200), start: z.number().int().min(0).max(4000) })).max(32).optional(),
})
export type MessageContext = z.infer<typeof contextSchema>
export type Mention = NonNullable<MessageContext['mentions']>[number]
export const messageSchema = z.object({
  reply: z.object({ id: z.string(), userId: z.string(), author: z.string(), content: z.string(), deleted: z.boolean().optional() }).optional(),
  mentions: contextSchema.shape.mentions,
  id: z.string(), userId: z.string(), author: z.string(), portrait: z.url().refine(value => value.startsWith('https://')).optional(), content: z.string(), createdAt: z.iso.datetime({ offset: true }),
})
export const tombstone = z.object({ id: z.string(), is_deleted: z.literal(true) })
export const moderation = z.object({
  id: z.uuid(), browser: z.boolean(), participants: z.array(z.object({ user_id: z.uuid(), is_muted: z.boolean() })),
})
export const callSchema = z.object({
  callId: z.string(), token: z.string(), url: z.string(), admissionId: z.uuidv4().optional(),
  browserPod: z.string().optional(), browserAttempt: z.uuid().optional(),
})

export type GroupMember = z.infer<typeof roomMemberSchema>
export type LiveRoom = z.infer<typeof roomSchema>
export type RoomStatus = NonNullable<LiveRoom['screeningState']> | 'unavailable'

export function roomStatus(room: LiveRoom): RoomStatus {
  if (room.presenceUnavailable) return 'unavailable'
  if (!room.screeningViewers) return 'idle'
  return room.screeningState ?? 'screening'
}
export type LiveMessage = z.infer<typeof messageSchema>

export const directSession = z.object({
  id: z.uuid(), peer: z.uuid(), name: z.string(), mode: z.enum(['call', 'screening']),
  guest: z.boolean().optional(), outgoing: z.boolean(), accepted: z.boolean(), roomReady: z.boolean().optional(), solo: z.boolean().optional(), declined: z.boolean().optional(),
}).nullable()
export const directCommand = z.union([
  z.object({ action: z.enum(['call', 'screening', 'accept', 'end']), id: z.uuid() }),
  z.object({ action: z.literal('invite'), id: z.uuid(), callId: z.uuid(), guest: z.uuid() }),
])
