import { z } from 'zod'

export const profileSchema = z.object({
  displayName: z.string().trim().min(1).refine(value => new TextEncoder().encode(value).length <= 100),
  avatarUrl: z.string().trim().max(2048).refine(value => {
    if (!value) return true
    const url = URL.parse(value)
    return Boolean(url && url.protocol === 'https:' && !url.username && !url.password)
  }),
})
