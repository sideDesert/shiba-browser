import type { QueryClient } from '@tanstack/react-query'
import { z } from 'zod'

export const endpoint = '/api/notifications'
const destination = z.object({
  kind: z.enum(['request', 'direct', 'group']), target: z.uuid(), name: z.string(), id: z.uuid(),
})
export const snapshot = z.array(destination.extend({
  visible: z.number().int().nonnegative().optional(),
  count: z.number().int().positive(), invites: z.number().int().nonnegative(), latestInvite: z.boolean(),
}))
export type Notice = z.infer<typeof snapshot>[number]
export type Destination = z.infer<typeof destination>
export const page = z.array(destination.extend({
  author: z.string(), preview: z.string(), invite: z.boolean(), createdAt: z.iso.datetime({ offset: true }),
}))
export type PanelItem = z.infer<typeof page>[number]

function noticeKey(item: Destination) {
  return item.kind + ':' + item.target
}

export function summarize(items: Notice[] | undefined) {
  const latest = new Map<string, Notice>()
  const unread = new Map<string, number>()
  const requests: string[] = []
  let chatCount = 0
  let total = 0
  for (const item of items ?? []) {
    const key = noticeKey(item)
    latest.set(key, item)
    if (item.kind === 'request') requests.push(item.id)
    else {
      unread.set(key, item.count)
      chatCount += item.count
    }
    const visible = item.visible ?? item.count
    total += visible
  }
  return { latest, unread, chatCount, total, revision: revision(latest.values()),
    requestIds: items && requests.join(','), requestCount: items && requests.length }
}

function revision(items: Iterable<Notice>) {
  return Array.from(items, item => [item.id, item.visible ?? item.count])
}

export function panelQuery(userId: string | undefined, feed: ReturnType<typeof summarize>, open: boolean) {
  return {
    queryKey: ['notification-panel', userId, feed.revision],
    enabled: open && feed.total > 0, gcTime: 0, refetchOnReconnect: true,
  }
}

export async function refreshNotices(client: QueryClient, userId: string | undefined) {
  const queryKey = ['notifications', userId]
  const version = () => JSON.stringify(revision(client.getQueryData<Notice[]>(queryKey) ?? []))
  const before = version()
  await client.invalidateQueries({ queryKey })
  if (version() === before) await client.invalidateQueries({ queryKey: ['notification-panel', userId] })
}
