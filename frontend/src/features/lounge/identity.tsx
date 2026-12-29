import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { useContext } from 'react'
import { ChatActivity } from '../rooms/chat/room-chat'
import { aqua } from '../../application/lounge/aqua/styles'
import { Row } from '../../application/lounge/aqua/parts'
import { api } from '../../lib/api'

const icons = { maya: 'Shiba', theo: 'Cassette', nina: 'Moon', star: 'Star', flower: 'Daisy', leaf: 'Sprout' }
export type Badge = keyof typeof icons
const choices = Object.keys(icons) as Badge[]
const schema = z.record(z.string(), z.enum(choices))
const key = ['lounge-icons']

function automatic(id: string) {
  let hash = 0
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0
  return choices[hash % choices.length]
}

export function useIdentity(ids: string[], visible = true) {
  const active = useContext(ChatActivity) === 'live'
  const unique = [...new Set(ids)].sort()
  const batches: string[][] = []
  for (let i = 0; i < unique.length; i += 100) batches.push(unique.slice(i, i + 100))
  const queries = useQueries({ queries: batches.map(batch => ({
    queryKey: [...key, batch],
    queryFn: ({ signal }: { signal: AbortSignal }) => api.get('/api/lounge-icons?ids=' + batch.join(','), schema, { signal }),
    enabled: active && visible, staleTime: 10000, refetchInterval: 15000,
  })) })
  const saved: Record<string, Badge> = Object.assign(Object.create(null), ...queries.map(query => query.data))
  return { saved, icon: (id: string) => saved[id] ?? automatic(id), failed: queries.some(query => query.isError) }
}

export function IconPicker({ id }: { id: string }) {
  const client = useQueryClient()
  const { saved, failed } = useIdentity([id])
  const change = useMutation({
    mutationFn: (icon: Badge | '') => api.patch('/api/lounge-icons', { icon }, z.object({ icon: z.string() })),
    onSuccess: async ({ icon }) => {
      await client.cancelQueries({ queryKey: key })
      client.setQueriesData<Record<string, string>>({ queryKey: key }, old => {
        if (!old) return old
        const next = { ...old }
        if (icon) next[id] = icon
        else delete next[id]
        return next
      })
      void client.invalidateQueries({ queryKey: key })
    },
  })
  function choose(value: Badge | '') {
    if (!change.isPending) change.mutate(value)
  }
  return <>
    <p className={aqua.caption}>Everyone sees this icon next to your name.</p>
    {failed && <p role="alert">Couldn’t load your icon.</p>}
    {change.isPending && <p role="status">Saving…</p>}
    {change.error && <p role="alert">{change.error.message}</p>}
    <div className="grid min-w-0 pointer-fine:gap-1">
      <Row name="Automatic" icon={automatic(id)} active={!saved[id]} click={() => choose('')} />
      {choices.map(value => <Row key={value} name={icons[value]} icon={value}
        active={saved[id] === value} click={() => choose(value)} />)}
    </div>
  </>
}
