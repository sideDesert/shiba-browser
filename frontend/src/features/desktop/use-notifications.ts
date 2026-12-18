import { useMutation, useQuery } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import { z } from 'zod'
import { api } from '../../lib/api'
import { toast } from '../../components/ui/toast'
import { soundEnabled, useSound } from '../../shared/audio/use-sound'
import type { RoomChat } from '../rooms/chat/room-chat'

const endpoint = '/api/notifications'
export const destination = z.object({
  kind: z.enum(['request', 'direct', 'group']), target: z.uuid(), name: z.string(), id: z.uuid(),
})
const snapshot = z.array(destination.extend({
  visible: z.number().int().nonnegative().optional(),
  count: z.number().int().positive(), invites: z.number().int().nonnegative(), latestInvite: z.boolean(),
}))
export type Notice = z.infer<typeof snapshot>[number]
const noticeKey = (item: Notice) => item.kind + ':' + item.target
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

export function useNotifications(userId: string | undefined, open: (item: z.infer<typeof destination>) => void) {
  const [reading, setReading] = useState<Reading>()
  const { data, dataUpdatedAt, refetch } = useQuery({
    queryKey: ['notifications', userId],
    queryFn: ({ signal }) => api.get(endpoint, snapshot, { signal }),
    enabled: typeof window !== 'undefined',
    refetchInterval: 5000, refetchIntervalInBackground: false, refetchOnWindowFocus: true, retry: false,
  })
  const playSound = useSound()
  const previous = useRef<Map<string, Notice>>(undefined)
  const notify = useEffectEvent((items: Notice[]) => {
    const before = previous.current
    const current = new Map(items.map(item => [noticeKey(item), item]))
    previous.current = current
    if (!before) return
    for (const [key, item] of before) {
      const next = current.get(key)
      if (!next || next.id !== item.id || next.visible === 0) toast.dismiss('notice-' + item.id)
    }
    const sounds = new Set<string>()
    for (const [key, item] of current) {
      const prior = before.get(key)
      if (item.visible === 0 || (prior && prior.id === item.id) || (reading && reading.key === key)) continue
      const request = item.kind === 'request'
      const invite = item.latestInvite || item.invites > (prior ? prior.invites : 0)
      if (request) sounds.add('request')
      else {
        if (invite) sounds.add('invite')
        if (!item.latestInvite) sounds.add('message')
      }
      toast.info(request ? 'Friend request' : invite ? 'Room invitation' :
        item.kind === 'group' ? 'Group message' : 'Direct message', {
        id: 'notice-' + item.id, description: (item.kind === 'group' ? 'In ' : 'From ') + item.name,
        data: request ? 'friend-request' : undefined, duration: 8000,
        action: { label: 'View', onAction: () => open(item), dismiss: true },
      })
    }
    const sound = (['invite', 'request', 'message'] as const).find(event => sounds.has(event) && soundEnabled(event))
    if (sound) playSound(sound)
  })
  useEffect(() => { if (data) notify(data) }, [data])

  const { mutateAsync: markRead } = useMutation({
    mutationFn: (item: Notice) => api.post(endpoint, { kind: item.kind, id: item.id }, z.void()),
  })
  const pending = useRef<string>(undefined)
  useEffect(() => {
    if (!reading || document.hidden) return
    const item = data && data.find(entry => noticeKey(entry) === reading.key)
    if (!item || pending.current === item.id || !reading.messages.some(message => message.id === item.id)) return
    pending.current = item.id
    void markRead(item)
      .then(() => refetch()).catch(() => {}).finally(() => {
        if (pending.current === item.id) pending.current = undefined
      })
  }, [data, dataUpdatedAt, reading, refetch, markRead])

  const unread = new Map<string, number>()
  let chatCount = 0
  for (const item of data ?? []) {
    if (item.kind === 'request') continue
    unread.set(noticeKey(item), item.count)
    chatCount += item.count
  }
  const panel = { userId, items: data, open }
  return { panel, requests: data && data.filter(item => item.kind === 'request'), chatCount, unread, setReading, refetch }
}
