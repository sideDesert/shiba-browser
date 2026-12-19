import { z } from 'zod'

export const roomSchema = z.object({
  id: z.string(),
  name: z.string(),
  portrait: z.string().optional(),
  description: z.string().optional(),
  role: z.enum(['master', 'admin', 'member']).transform(role => role === 'master' ? 'admin' as const : role),
  memberCount: z.number().int().nonnegative().optional(),
  presenceUnavailable: z.boolean().optional(),
  screeningViewers: z.number().int().nonnegative().optional(),
})
export const cinemaPersonSchema = z.object({ id: z.string(), name: z.string(), portrait: z.string().optional() })
export const roomMemberSchema = cinemaPersonSchema.extend({ role: roomSchema.shape.role.optional() })
export const cinemaPeopleSchema = z.array(z.object({ label: z.string(), members: z.array(roomMemberSchema) }))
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
export const callSchema = z.object({ callId: z.string(), token: z.string(), url: z.string(), browserPod: z.string().optional() })

export type LiveRoom = z.infer<typeof roomSchema>
export type LiveMessage = z.infer<typeof messageSchema>
export type CinemaPeople = z.infer<typeof cinemaPeopleSchema>
