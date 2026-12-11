import { z } from 'zod'

export const roomSchema = z.object({
  id: z.string(),
  name: z.string(),
  portrait: z.string().optional(),
  inviteCode: z.string(),
  description: z.string().optional(),
  role: z.enum(['master', 'admin', 'member']),
  memberCount: z.number().int().nonnegative().optional(),
  presenceUnavailable: z.boolean().optional(),
  screeningViewers: z.number().int().nonnegative().optional(),
})
export const cinemaPersonSchema = z.object({ id: z.string(), name: z.string(), portrait: z.string().optional() })
export const roomMemberSchema = cinemaPersonSchema.extend({ role: roomSchema.shape.role.optional() })
export const cinemaPeopleSchema = z.array(z.object({ label: z.string(), members: z.array(cinemaPersonSchema) }))
export const addFriendsSchema = z.object({ added: z.number().int().nonnegative() })
export const messageSchema = z.object({
  id: z.string(), userId: z.string(), author: z.string(), portrait: z.url().refine(value => value.startsWith('https://')).optional(), content: z.string(), createdAt: z.iso.datetime({ offset: true }),
})
export const callSchema = z.object({ callId: z.string(), token: z.string(), url: z.string() })

export type LiveRoom = z.infer<typeof roomSchema>
export type LiveMessage = z.infer<typeof messageSchema>
