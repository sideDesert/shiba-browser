import { useEffect, useState } from 'react'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { AltArrowDownIcon, BellCheckIcon, BellIcon, CloseIcon } from '@solar-icons/react/linear'
import { z } from 'zod'
import { Button } from '../../components/ui/button'
import { CountBadge } from '../../components/ui/count-badge'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '../../components/ui/popover'
import { toast } from '../../components/ui/toast'
import { api } from '../../lib/api'
import { AppIcon } from './apps'
import { destination, type Notice } from './use-notifications'
import './notification-panel.css'

const endpoint = '/api/notifications'
const page = z.array(destination.extend({
  author: z.string(), preview: z.string(), invite: z.boolean(), createdAt: z.iso.datetime({ offset: true }),
}))
type Item = z.infer<typeof page>[number]
type Props = { mobile: boolean; userId?: string; items?: Notice[]; open: (item: Item) => void }
type Clear = { action: 'dismiss'; scope: 'item' | 'stack' | 'all'; kind: Item['kind']; id: string }
type Undo = { action: 'undo'; id: string }

function stackKey(item: z.infer<typeof destination>) {
  return item.kind === 'request' ? 'request' : item.kind + ':' + item.target
}

function age(stamp: string) {
  const minutes = Math.floor((Date.now() - Date.parse(stamp)) / 60000)
  if (minutes < 1) return 'now'
  if (minutes < 60) return minutes + 'm'
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h'
  return Math.floor(minutes / 1440) + 'd'
}

export function NotificationPanel({ mobile, userId, items, open }: Props) {
  const client = useQueryClient()
  const [shown, setShown] = useState(false)
  const [batch, setBatch] = useState<string>()
  const [expanded, setExpanded] = useState<string[]>([])
  const feed = useInfiniteQuery({
    queryKey: ['notification-panel', userId], enabled: shown, gcTime: 0, retry: false,
    initialPageParam: undefined as Item | undefined,
    queryFn: ({ signal, pageParam }) => {
      const query = new URLSearchParams({ panel: '1' })
      if (pageParam) {
        query.set('before', pageParam.createdAt)
        query.set('id', pageParam.id)
      }
      return api.get(endpoint + '?' + query, page, { signal })
    },
    getNextPageParam: last => last.length === 50 ? last.at(-1) : undefined,
  })
  useEffect(() => {
    void client.invalidateQueries({ queryKey: ['notification-panel', userId] }, { cancelRefetch: false })
  }, [items, client, userId])

  const change = useMutation({
    mutationFn: async (command: Clear | Undo) => {
      if (command.action === 'dismiss') return (await api.post(endpoint, command, z.object({ batch: z.uuid() }))).batch
      await api.post(endpoint, command, z.void())
    },
    onSuccess: async (id) => {
      setBatch(id)
      await Promise.all([
        client.invalidateQueries({ queryKey: ['notifications', userId] }),
        client.invalidateQueries({ queryKey: ['notification-panel', userId] }),
      ])
    },
    onError: () => toast.error('Couldn’t update notifications. Try again.'),
  })
  function clear(item: Item, scope: Clear['scope']) {
    change.mutate({ action: 'dismiss', scope, kind: item.kind, id: item.id }, {
      onSuccess: () => {
        for (const notice of alerts) {
          if (scope === 'all' || notice.id === item.id || (scope === 'stack' && stackKey(notice) === stackKey(item))) {
            toast.dismiss('notice-' + notice.id)
          }
        }
      },
    })
  }
  const counts = new Map<string, number>()
  let total = 0
  for (const item of items ?? []) {
    const key = stackKey(item)
    const count = item.visible ?? item.count
    counts.set(key, (counts.get(key) ?? 0) + count)
    total += count
  }
  const alerts = feed.data ? feed.data.pages.flat() : []
  const stacks = new Map<string, Item[]>()
  for (const item of alerts) {
    const key = stackKey(item)
    if (!stacks.has(key)) stacks.set(key, [])
    stacks.get(key)!.push(item)
  }
  return <Popover open={shown} onOpenChange={setShown}>
    <PopoverTrigger aria-label="Notifications" aria-description={total + ' notifications'}
      render={<Button variant="ghost" size="bar" className="notification-trigger" />}>
      <BellIcon size={14} /><CountBadge count={total} />
    </PopoverTrigger>
    <PopoverContent className="notification-panel" data-mobile={mobile || undefined}
      side="bottom" align="end" alignOffset={mobile ? 0 : -82} sideOffset={mobile ? 7 : 12} collisionPadding={mobile ? 12 : 10}>
      {shown && <>
        <header>
          <PopoverTitle>Notifications</PopoverTitle>
          {batch && <Button variant="ghost" size="notification" disabled={change.isPending}
            onClick={() => change.mutate({ action: 'undo', id: batch })}>Undo</Button>}
          {alerts.length > 0 && <Button variant="ghost" size="notification" disabled={change.isPending}
            onClick={() => clear(alerts[0], 'all')}>Clear all</Button>}
          <Button variant="ghost" size="compact" iconOnly aria-label="Close notifications" onClick={() => setShown(false)}><CloseIcon size={16} /></Button>
        </header>
        {feed.isPending ? <p>Loading notifications…</p> : feed.isError ?
          <p>Couldn’t load notifications. <Button onClick={() => void feed.refetch()}>Retry</Button></p> :
          !alerts.length && <p><BellCheckIcon size={28} />You’re all caught up</p>}
        {Array.from(stacks, ([key, rows]) => {
          const first = rows[0]
          const title = first.kind === 'request' ? 'Friends' : first.name
          const count = Math.max(rows.length, counts.get(key) ?? 0)
          const multi = count > 1
          const show = multi && expanded.includes(key)
          return <div key={key} className="notice-pile" data-layers={show ? 0 : Math.min(count - 1, 2)}>
            <section>
              <header>
                {multi ? <Button variant="unstyled" size="stack" aria-expanded={show}
                  onClick={() => setExpanded(show ? expanded.filter(k => k !== key) : [...expanded, key])}>
                  <span dir="auto">{title}</span><CountBadge count={count} /><AltArrowDownIcon size={14} />
                </Button> : <span dir="auto">{title}</span>}
                {multi && <Button variant="ghost" size="compact" aria-label={'Clear ' + title}
                  disabled={change.isPending} onClick={() => clear(first, 'stack')}>Clear</Button>}
              </header>
              {(show ? rows : [first]).map(item => {
                const request = item.kind === 'request'
                const body = request ? 'Sent you a friend request.' : item.invite ? 'Invited you to a room.' : item.preview
                return <article key={item.id}>
                  <Button variant="unstyled" size="stack" onClick={() => { setShown(false); open(item) }}>
                    <AppIcon id={request ? 'friends' : item.invite ? 'rooms' : 'chat'} />
                    <span dir="auto">{item.kind === 'direct' ? item.invite ? 'Room invitation' : 'Direct message' : item.author}</span>
                    <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>{age(item.createdAt)}</time>
                    <span dir="auto">{body}</span>
                  </Button>
                  <Button variant="ghost" size="compact" iconOnly aria-label={'Dismiss notification from ' + item.author}
                    disabled={change.isPending} onClick={() => clear(item, 'item')}><CloseIcon size={14} /></Button>
                </article>
              })}
            </section>
          </div>
        })}
        {feed.hasNextPage && <Button disabled={feed.isFetching} onClick={() => void feed.fetchNextPage()}>Load older notifications</Button>}
      </>}
    </PopoverContent>
  </Popover>
}
