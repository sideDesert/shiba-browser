import { type QueryClient, useQuery, useQueryClient, skipToken } from '@tanstack/react-query'
import { runMutation } from '../../../lib/query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { liveApi, type LiveMessage } from '../live-api'
import type { Mention } from '../room-contracts'
import { moveMentions } from './mentions'

export type ChatPreview = {
  messages: LiveMessage[]
  send: (content: string, latest: LiveMessage | undefined) => LiveMessage
}

type ChatSource = string | ChatPreview | { peerId: string }

type ChatState = {
  messages: LiveMessage[]
  draft: string
  reply?: LiveMessage
  mentions: Mention[]
  sending: boolean
  connected: boolean
  deleted: boolean
  sendError: string
}

function mergeMessages(existing: LiveMessage[], received: LiveMessage[]) {
  const messages = new Map(existing.map(message => [message.id, message]))
  for (const message of received) messages.set(message.id, message)
  return [...messages.values()].sort((a, b) =>
    Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id),
  )
}

export function exceedsMessageLimit(text: string) {
  return new TextEncoder().encode(text.trim()).byteLength > 4000
}

function historyKey(source: ChatSource) {
  return typeof source === 'string' ? ['room', source, 'history'] :
    'peerId' in source ? ['direct', source.peerId, 'history'] : ['preview']
}

function chatSession(source: ChatSource, client: QueryClient) {
  const preview = typeof source !== 'string' && 'messages' in source
  let state: ChatState = {
    messages: preview ? source.messages : [], draft: '', mentions: [], sending: false,
    connected: false, deleted: false, sendError: '',
  }
  const listeners = new Set<() => void>()

  function update(changes: Partial<ChatState>) {
    state = { ...state, ...changes }
    for (const listener of listeners) listener()
  }

  function connect() {
    if (typeof source !== 'string') return
    const queryKey = historyKey(source)
    let closed = false
    let queued = false
    async function refresh() {
      if (queued) return
      queued = true
      const pending = client.getQueryCache().find({ queryKey })
      if (pending && pending.promise) await pending.promise.catch(() => {})
      queued = false
      if (!closed) void client.invalidateQueries({ queryKey })
    }
    const stop = liveApi.subscribe(source, change => {
      if (change === 'messages') {
        void refresh()
        void client.invalidateQueries({ queryKey: ['notifications'] })
      } else if (change === 'membership') {
        void client.invalidateQueries({ queryKey: ['room', source, 'members'] })
        void client.invalidateQueries({ queryKey: ['rooms'] })
      } else if (change === 'room-deleted') update({ deleted: true })
    }, connected => {
      update({ connected })
      if (connected) void refresh()
    })
    return () => {
      closed = true
      stop()
      update({ connected: false })
    }
  }

  async function send() {
    const { draft, reply, mentions } = state
    const trim = draft.length - draft.trimStart().length
    const context = {
      replyToId: reply && reply.id,
      mentions: mentions.length ? mentions.map(m => ({ ...m, start: m.start - trim })) : undefined,
    }
    const content = draft.trim()
    if (!content || exceedsMessageLimit(content) || state.sending) return false
    update({ sending: true, sendError: '' })
    try {
      const message = preview
        ? { ...source.send(content, state.messages.at(-1)), reply, mentions }
        : await runMutation(client, () => typeof source === 'string'
          ? liveApi.send(source, content, context) : liveApi.directSend(source.peerId, content, context))
      if (!preview) client.setQueryData<LiveMessage[]>(historyKey(source), old => mergeMessages(old ?? [], [message]))
      update({
        ...(preview ? { messages: mergeMessages(state.messages, [message]) } : {}),
        ...(state.draft === draft && state.mentions === mentions ? { draft: '', mentions: [] } : {}),
        ...(state.reply === reply ? { reply: undefined } : {}),
        sending: false,
      })
      return true
    } catch (error) {
      update({ sending: false, sendError: error instanceof Error ? error.message : 'Message couldn’t be sent.' })
      return false
    }
  }

  const session = {
    source,
    connect,
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setReply: (reply?: LiveMessage) => update({ reply, sendError: '' }),
    setDraft(draft: string, added?: Mention) {
      const mentions = moveMentions(state.draft, draft, state.mentions)
      update({ draft, mentions: added ? [...mentions, added].sort((a, b) => a.start - b.start) : mentions, sendError: '' })
    },
    send,
  }
  return session
}

export type DraftSessions = Map<string, ReturnType<typeof chatSession>>

export function useRoomChat(source: ChatSource, drafts?: DraftSessions) {
  const client = useQueryClient()
  const key = typeof source === 'string' ? 'group:' + source : 'peerId' in source ? 'direct:' + source.peerId : undefined
  const [session, setSession] = useState(() => (key && drafts && drafts.get(key)) || chatSession(source, client))
  if (session.source !== source && !drafts) setSession(chatSession(source, client))
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot)
  const preview = typeof source !== 'string' && 'messages' in source
  const queryKey = historyKey(source)
  const history = useQuery({
    queryKey,
    queryFn: preview ? skipToken : async ({ signal }) => {
      const received = await (typeof source === 'string' ? liveApi.history(source, signal)
        : liveApi.directHistory(source.peerId, signal))
      return mergeMessages(client.getQueryData<LiveMessage[]>(queryKey) ?? [], received)
    },
    refetchInterval: state.connected || preview ? false : 5000,
  })
  useEffect(session.connect, [session])
  useEffect(() => {
    if (!drafts || !key) return
    if (state.deleted || (!state.draft && !state.reply && !state.sending)) drafts.delete(key)
    else drafts.set(key, session)
  }, [drafts, key, session, state.deleted, state.draft, state.reply, state.sending])
  return { ...state, key, roomId: typeof source === 'string' ? source : undefined,
    preview, messages: history.data ?? state.messages, loaded: preview || history.data !== undefined,
    loadError: history.error ? history.error.message : '', send: session.send, retry: () => void history.refetch(),
    setDraft: session.setDraft, setReply: session.setReply }
}

export type RoomChat = ReturnType<typeof useRoomChat>
