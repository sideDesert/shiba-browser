import { z } from 'zod'

export const person = z.object({ id: z.uuid(), name: z.string(), portrait: z.url().refine(value => value.startsWith('https://')).optional() })
const invitation = z.object({ id: z.uuid(), person })
export const contacts = z.object({
  friends: z.array(person),
  received: z.array(invitation),
  sent: z.array(invitation),
})
export const friendAction = z.object({ action: z.enum(['invite', 'accept']), id: z.uuid() })

export type Person = z.infer<typeof person>
export type Contacts = z.infer<typeof contacts>
