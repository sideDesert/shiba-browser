import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import { z } from 'zod'
import { api } from '../../lib/api'
import { toast } from '../../components/ui/toast'
import { useNotificationChime } from './notifications'
import type { RoomChat } from '../rooms/chat/room-chat'

const endpoint = '/api/notifications'
const snapshot = z.array(z.object({
  kind: z.enum(['request', 'direct', 'group']), target: z.uuid(), name: z.string(), id: z.uuid(),
  count: z.number().int().positive(), invites: z.number().int().nonnegative(), latestInvite: z.boolean(),
}))
export type Notice = z.infer<typeof snapshot>[number]
type Reading = { key: string; messages: RoomChat['messages'] }
export const ReadingChat = createContext<((chat?: Reading) => void) | undefined>(undefined)

export function useReadingChat(chat: RoomChat, atBottom: boolean) {
  const report = useContext(ReadingChat)
  useEffect(() => {
    if (!report || !chat.key || !atBottom || !chat.loaded) return
    report({ key: chat.key, messages: chat.messages })
    return () => report(undefined)
  }, [report, chat.key, chat.messages, chat.loaded, atBottom])
}

export function useNotifications(userId: string | undefined, open: (item: Notice) => void) {
  const [reading, setReading] = useState<Reading>()
  const { data, dataUpdatedAt, refetch } = useQuery({
    queryKey: ['notifications', userId],
    queryFn: ({ signal }) => api.get(endpoint, snapshot, { signal }),
    enabled: typeof window !== 'undefined',
    refetchInterval: 5000, refetchIntervalInBackground: false, refetchOnWindowFocus: true, retry: false,
  })
  const play = useNotificationChime()
  const previous = useRef<Set<string>>(undefined)
  const notify = useEffectEvent((items: Notice[]) => {
    const before = previous.current
    const ids = new Set(items.map(item => item.id))
    previous.current = ids
    if (!before) return
    for (const id of before) if (!ids.has(id)) toast.dismiss('notice-' + id)
    const incoming = items.filter(item => !before.has(item.id) && (!reading || reading.key !== item.kind + ':' + item.target))
    if (incoming.length) play()
    for (const item of incoming) {
      const request = item.kind === 'request'
      toast.info(request ? 'Friend request' : item.latestInvite ? 'Room invitation' :
        item.kind === 'group' ? 'Group message' : 'Direct message', {
        id: 'notice-' + item.id, description: (item.kind === 'group' ? 'In ' : 'From ') + item.name,
        data: request ? 'friend-request' : undefined, duration: 8000,
        action: { label: 'View', onAction: () => open(item), dismiss: true },
      })
    }
  })
  useEffect(() => { if (data) notify(data) }, [data])

  const pending = useRef<string>(undefined)
  useEffect(() => {
    if (!reading || document.hidden) return
    const item = data && data.find(entry => entry.kind + ':' + entry.target === reading.key)
    if (!item || pending.current === item.id || !reading.messages.some(message => message.id === item.id)) return
    pending.current = item.id
    void api.post(endpoint, { kind: item.kind, id: item.id }, z.void())
      .then(() => refetch()).catch(() => {}).finally(() => {
        if (pending.current === item.id) pending.current = undefined
      })
  }, [data, dataUpdatedAt, reading, refetch])

  const unread = new Map<string, number>()
  let chatCount = 0
  for (const item of data ?? []) {
    if (item.kind === 'request') continue
    unread.set(item.kind + ':' + item.target, item.count)
    chatCount += item.count
  }
  return { requests: data && data.filter(item => item.kind === 'request'), chatCount, unread, setReading, refetch }
}
