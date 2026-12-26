import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { z } from 'zod'
import { api } from '../../lib/api'
import { toast } from '../../components/ui/toast'
import { pingOnce, soundEnabled, useSound } from '../../shared/audio/use-sound'
import type { usePush } from './use-push'
import type { RoomChat } from '../rooms/chat/room-chat'
import { friendsApi } from '../friends/friends-api'
import { endpoint, snapshot, summarize, type Destination, type Notice, type PanelItem } from './notice-feed'

function noticeSymbol(kind: Notice['kind']) {
  return kind === 'request' ? [96, 16, 22, 25, 22, 16, 104, 28, 8] : [127, 67, 69, 73, 81, 73, 69, 67, 127]
}

function badge(count: number) {
  if (typeof navigator.setAppBadge === 'function') void navigator.setAppBadge(count).catch(() => {})
}

export type NoticeAction = { id: string; label: string; run: () => void | Promise<void>; resolvedLabel?: string }
export type NoticePanel = ReturnType<typeof useNotifications>['notices']
export type DisplayNotice = ReturnType<NoticePanel['display']>
export type NoticeActions = {
  push?: ReturnType<typeof usePush>
  dismiss: (item: DisplayNotice) => Promise<string>
  undo: (batch: string) => Promise<void>
}

const emptyFeed = summarize(undefined)
const clock = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' })
export type Reading = { key: string; messages: RoomChat['messages'] }
export function useNotifications(userId: string | undefined, path: string, open: (item: Pick<Destination, 'kind' | 'target'> & { invite?: boolean }) => void) {
  const client = useQueryClient()
  const [reading, setReading] = useState<Reading>()
  const feedKey = ['notifications', userId]
  const { data, dataUpdatedAt, refetch, isError } = useQuery({
    queryKey: feedKey,
    queryFn: ({ signal }) => api.get(endpoint, snapshot, { signal }),
    select: summarize,
    notifyOnChangeProps: () => {
      if (!client.getQueryData(feedKey)) return ['data', 'isError']
      const unread = reading && client.getQueryData<Notice[]>(feedKey)
      const retryReceipt = reading && unread && unread.some(item => item.kind + ':' + item.target === reading.key &&
        reading.messages.some(message => message.id === item.id))
      return retryReceipt ? ['data', 'dataUpdatedAt'] : ['data']
    },
    enabled: typeof window !== 'undefined',
    refetchInterval: 5000, refetchIntervalInBackground: false, refetchOnWindowFocus: true, refetchOnReconnect: true, retry: false,
  })
  const { latest, unread, chatCount, requestIds, requestCount } = data ?? emptyFeed
  const notificationCount = chatCount + (requestCount ?? 0)
  useEffect(() => {
    if (!notificationCount) return
    const title = document.title
    const next = '(' + notificationCount + ') ' + title
    document.title = next
    return () => { if (document.title === next) document.title = title }
  }, [notificationCount, path])
  useEffect(() => badge(notificationCount), [notificationCount])
  useEffect(() => () => badge(0), [])
  useSound()
  const delivered = useRef(new Set<string>())
  const openPush = useEffectEvent((kind: string, target: string) => {
    if ((kind === 'direct' || kind === 'group' || kind === 'request') && z.uuid().safeParse(target).success) {
      open({ kind, target })
    }
  })
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1)).get('notice')
    if (hash) {
      history.replaceState(history.state, '', location.pathname + location.search)
      const [kind, target] = hash.split(':')
      openPush(kind, target)
    }
    async function receive({ data, ports }: MessageEvent) {
      if (!data) return
      if (data.type === 'shiba-open') openPush(data.kind, data.target)
      if (data.type !== 'shiba-push') return
      if (!data.focused || !document.hasFocus()) {
        const ids = delivered.current
        if (ids.size >= 128) ids.delete(ids.values().next().value!)
        ids.add(data.id)
      }
      const feed = await Promise.race([
        refetch({ cancelRefetch: false }).then(result => result.data),
        new Promise<undefined>(resolve => setTimeout(resolve, 500)),
      ])
      const item = feed && feed.latest.get(data.kind + ':' + data.target)
      const event = data.kind === 'request' ? 'request'
        : item && item.id === data.id && item.latestInvite ? 'invite' : 'message'
      const handled = await pingOnce([data.id], event, data.deadline)
      if (ports[0]) ports[0].postMessage(handled)
    }
    const worker = navigator.serviceWorker
    if (!worker) return
    worker.addEventListener('message', receive)
    return () => worker.removeEventListener('message', receive)
  }, [refetch])
  const previous = useRef<Map<string, Notice>>(undefined)
  const notify = useEffectEvent((current: Map<string, Notice>) => {
    const before = previous.current
    previous.current = current
    if (!before) return
    for (const [key, item] of before) {
      const next = current.get(key)
      if (!next || next.id !== item.id || next.visible === 0) toast.dismiss('notice-' + item.id)
    }
    const sounds = new Set<string>()
    const ids: string[] = []
    for (const [key, item] of current) {
      const prior = before.get(key)
      if (delivered.current.delete(item.id) || item.visible === 0 || (prior && prior.id === item.id) || (reading && reading.key === key)) continue
      ids.push(item.id)
      const request = item.kind === 'request'
      const invite = item.latestInvite || item.invites > (prior ? prior.invites : 0)
      if (request) sounds.add('request')
      else {
        if (invite) sounds.add('invite')
        if (!item.latestInvite) sounds.add('message')
      }
      if (invite) void client.invalidateQueries({ queryKey: ['room-invitations', userId] })
      toast.info(request ? 'Friend request' : invite ? 'Room invitation' :
        item.kind === 'group' ? 'Group message' : 'Direct message', {
        id: 'notice-' + item.id, description: (item.kind === 'group' ? 'In ' : 'From ') + item.name,
        symbol: noticeSymbol(item.kind), duration: 8000,
        action: { label: 'View', onAction: () => open({ ...item, invite }) },
      })
    }
    const sound = (['invite', 'request', 'message'] as const).find(event => sounds.has(event) && soundEnabled(event))
    if (sound && !document.hidden) void pingOnce(ids, sound)
  })
  useEffect(() => { if (data) notify(latest) }, [data, latest])

  const receipts = useRef(new Map<string, number | 'pending'>())
  const { mutate: markRead } = useMutation({
    mutationFn: ({ kind, id }: Notice) => api.post(endpoint, { kind, id }, z.void()),
    onSuccess: async (_, item) => {
      const feed = await refetch()
      const latestItem = feed.data && feed.data.latest.get(item.kind + ':' + item.target)
      if (latestItem && latestItem.id === item.id) {
        receipts.current.set(item.id, feed.dataUpdatedAt)
      } else receipts.current.delete(item.id)
    },
    onError: (_, item) => { receipts.current.delete(item.id) },
  })
  useEffect(() => {
    for (const [id, confirmed] of receipts.current) {
      if (confirmed !== 'pending' && confirmed !== dataUpdatedAt) receipts.current.delete(id)
    }
    if (!reading || document.hidden) return
    const item = latest.get(reading.key)
    if (!item || receipts.current.has(item.id) || !reading.messages.some(message => message.id === item.id)) return
    receipts.current.set(item.id, 'pending')
    markRead(item)
  }, [latest, dataUpdatedAt, reading, markRead])

  async function respond(id: string, action: 'accept' | 'reject') {
    await friendsApi.act(action, id)
    await Promise.all([client.invalidateQueries({ queryKey: ['friends'] }), refetch()])
  }
  const display = (item: PanelItem) => ({
    ...item, sender: item.author || item.name,
    time: clock.format(new Date(item.createdAt)),
    subject: item.kind === 'request' ? 'Friend request' : item.invite ? 'Room invitation' : item.name,
    body: item.preview,
    symbol: noticeSymbol(item.kind),
    actions: item.kind === 'request' ? [
      { id: 'accept', label: 'ACCEPT', run: () => respond(item.id, 'accept'), resolvedLabel: 'ACCEPTED' },
      { id: 'decline', label: 'DECLINE', run: () => respond(item.id, 'reject'), resolvedLabel: 'DECLINED' },
    ] : [{ id: 'open', label: item.invite ? 'VIEW INVITE' : 'OPEN CHAT', run: () => open(item) }],
  })
  const notices = { userId, feed: data ?? emptyFeed, loading: !data, retry: !data && isError ? refetch : undefined, display }
  return { notices, notificationCount, requestIds, unread, setReading, refetch }
}
