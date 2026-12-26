import { Session } from '../../../lib/session'
import { z } from 'zod'
import { pictureError } from '../../../shared/picture'
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react'
import { liveApi, type LiveMessage } from '../live-api'
import type { Mention } from '../room-contracts'
import { activeCall, directHistoryKey, moderation, roomList, roomMembers } from '../room-queries'
import { prepareMessage, validateDraft, type Composer } from './outgoing'
import { moveMentions } from './mentions'

export type ChatKey = `${'group' | 'direct'}:${string}`

type ChatState = Composer & {
  connection: 'detached' | 'polling' | 'connected' | 'deleted'
  attachment:
    | { phase: 'empty' }
    | { phase: 'invalid'; issue: string }
    | { phase: 'selected'; file: File; uploadedId?: string }
    | { phase: 'uploading'; file: File; controller: AbortController }
    | { phase: 'failed'; file: File; issue: string }
}

const emptyHistory: LiveMessage[] = []
const groupHistoryKey = (id: string) => ['room', id, 'history'] as const

function mergeMessages(existing: LiveMessage[], received: (LiveMessage | { id: string; is_deleted: true })[]) {
  if (!received.length) return existing
  if (received.length === existing.length && received.every((entry, i): entry is LiveMessage =>
    !('is_deleted' in entry) && entry.id === existing[i].id && entry.createdAt === existing[i].createdAt)) return received
  const [first] = received
  const last = existing.at(-1)
  if (received.length === 1 && !('is_deleted' in first) && (!last || Date.parse(first.createdAt) > Date.parse(last.createdAt))
    && !existing.some(message => message.id === first.id)) return [...existing, first]
  const messages = new Map<string, LiveMessage>()
  for (const message of existing) messages.set(message.id, message)
  for (const message of received) {
    if ('is_deleted' in message) messages.delete(message.id)
    else messages.set(message.id, message)
  }
  return Array.from(messages.values(), message => ({ message, time: Date.parse(message.createdAt) }))
    .sort((a, b) => a.time - b.time || a.message.id.localeCompare(b.message.id))
    .map(entry => entry.message)
}

const initial: ChatState = {
  draft: '', mentions: [], delivery: 'idle', connection: 'detached', attachment: { phase: 'empty' },
}
export type DraftSessions = Map<ChatKey, ChatSession>
export function openChat(key: ChatKey, client: QueryClient, drafts: DraftSessions) {
  return drafts.get(key) ?? new ChatSession(client, key, drafts)
}

class ChatSession extends Session<ChatState> {
  readonly history
  readonly roomId
  private readonly target
  private readonly post
  constructor(client: QueryClient, private key: ChatKey, private drafts: DraftSessions) {
    super(client, initial)
    const [kind, target] = key.split(':')
    const group = kind === 'group'
    const queryKey = group ? groupHistoryKey(target) : directHistoryKey(target)
    const read = group ? liveApi.history : liveApi.directHistory
    this.target = target
    this.roomId = group ? target : undefined
    this.post = group ? liveApi.send : liveApi.directSend
    this.history = {
      queryKey,
      async queryFn({ signal }: { signal: AbortSignal }) {
        const received = await read(target, signal)
        return mergeMessages(client.getQueryData<LiveMessage[]>(queryKey) ?? emptyHistory, received)
      },
    }
  }

  snapshot = this.getSnapshot
  get deleted() { return this.state.connection === 'deleted' }

  protected transition(next: ChatState) {
    if (this.deleted) return false
    const { connection, draft, reply, delivery, attachment } = next
    const empty = !draft && !reply && delivery !== 'sending' && !('file' in attachment)
    if (connection !== 'deleted' && (connection !== 'detached' || !empty)) this.drafts.set(this.key, this)
    else if (this.drafts.get(this.key) === this) this.drafts.delete(this.key)
  }

  discard() {
    const { attachment } = this.state
    if (attachment.phase === 'uploading') attachment.controller.abort()
    this.update({ ...initial, connection: 'deleted', reply: undefined })
  }

  connect = (onDeleted?: () => void) => {
    if (this.deleted) return
    this.update({ connection: 'polling' })
    const detach = () => { this.update({ connection: 'detached' }) }
    const { client, target, history: { queryKey } } = this
    if (!this.roomId) return detach
    let refreshState: 'idle' | 'queued' | 'closed' = 'idle'
    const closed = () => refreshState === 'closed' || this.deleted
    async function refresh() {
      if (refreshState !== 'idle') return
      refreshState = 'queued'
      const pending = client.getQueryCache().find({ queryKey })
      if (pending && pending.promise) await pending.promise.catch(() => {})
      if (closed()) return
      refreshState = 'idle'
      void client.invalidateQueries({ queryKey })
    }
    const stop = liveApi.subscribe(target, change => {
      if (closed()) return
      if (change === 'room-deleted') {
        this.discard()
        return onDeleted && onDeleted()
      }
      if (change === 'offline') return this.update({ connection: 'polling' })
      if (change === 'ready') this.update({ connection: 'connected' })
      if (change === 'messages' || change === 'ready') void refresh()
      if (change === 'browser' || change === 'ready') {
        void client.invalidateQueries({ queryKey: activeCall(target).queryKey })
        void client.invalidateQueries({ queryKey: moderation(target).queryKey })
      }
      if (change === 'membership' || change === 'ready') void client.invalidateQueries({ queryKey: roomMembers(target).queryKey })
      void client.invalidateQueries({ queryKey: change === 'messages' ? ['notifications'] : roomList.queryKey })
    })
    return () => {
      refreshState = 'closed'
      stop()
      detach()
    }
  }

  send = async () => {
    const { attachment } = this.state
    if (this.deleted || attachment.phase === 'uploading' || attachment.phase === 'invalid') return false
    const outgoing = prepareMessage(this.state, 'file' in attachment)
    if (!outgoing) return false
    const { content, context, acknowledge } = outgoing
    this.update({ delivery: 'sending' })
    let payload = content
    if ('file' in attachment) {
      const id = await this.uploadImage()
      if (!id || this.deleted) return false
      payload = (content ? content + ' ' : '') + '[image:' + id + ']'
    }
    try {
      const message = await this.mutate(() => this.post(this.target, payload, context))
      if (this.deleted) return false
      this.client.setQueryData<LiveMessage[]>(this.history.queryKey, old => mergeMessages(old ?? [], [message]))
      this.update({ ...acknowledge(this.state), attachment: initial.attachment })
      return true
    } catch (error) {
      this.update({ delivery: { error: error instanceof Error ? error.message : 'Message couldn’t be sent.' } })
      return false
    }
  }

  private edit(changes: Partial<Pick<Composer, 'draft' | 'mentions' | 'reply'>>) {
    this.update({ ...changes, delivery: this.state.delivery === 'sending' ? 'sending' : 'idle' })
  }

  private async uploadImage() {
    const { attachment } = this.state
    if (this.deleted || (attachment.phase !== 'selected' && attachment.phase !== 'failed')) return
    if (attachment.phase === 'selected' && attachment.uploadedId) return attachment.uploadedId
    const { file } = attachment
    const controller = new AbortController()
    this.update({ attachment: { phase: 'uploading', file, controller } })
    try {
      const response = await fetch('/api/attachments?' + new URLSearchParams({ kind: this.roomId ? 'group' : 'direct', target: this.target }), {
        method: 'POST', headers: { 'Content-Type': file.type }, body: file, signal: controller.signal,
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.message || 'Image upload failed.')
      const { id } = z.object({ id: z.uuid() }).parse(body)
      if (controller.signal.aborted) return
      this.update({ attachment: { phase: 'selected', file, uploadedId: id } })
      return id
    } catch (error) {
      if (controller.signal.aborted) return
      const issue = error instanceof Error ? error.message : 'Upload failed.'
      this.update({ delivery: 'idle', attachment: { phase: 'failed', file, issue } })
    }
  }

  pick = (file?: File) => {
    const { delivery, attachment } = this.state
    if (attachment.phase === 'uploading' && !file) attachment.controller.abort()
    else if (delivery === 'sending' || attachment.phase === 'uploading') return
    if (!file) return this.update({ delivery: 'idle', attachment: initial.attachment })
    const issue = pictureError(file)
    this.update({ delivery: 'idle', attachment: issue ? { phase: 'invalid', issue } : { phase: 'selected', file } })
  }

  setReply = (reply?: LiveMessage) => this.edit({ reply })
  setDraft = (draft: string, added?: Mention) => {
    const mentions = moveMentions(this.state.draft, draft, this.state.mentions)
    this.edit({ draft, mentions: added ? [...mentions, added].sort((a, b) => a.start - b.start) : mentions })
  }
}

export const ChatEnabled = createContext(true)

export function useRoomChat(key: ChatKey, drafts: DraftSessions, onDeleted?: () => void) {
  const enabled = useContext(ChatEnabled)
  const client = useQueryClient()
  const [session] = useState(() => openChat(key, client, drafts))
  const { subscribe, snapshot, history: options, connect, roomId, send, pick, setReply, setDraft } = session
  const state = useSyncExternalStore(subscribe, snapshot, snapshot)
  const { delivery, connection, ...composer } = state
  const deleted = connection === 'deleted'
  const history = useQuery({
    ...options,
    enabled: enabled && !deleted,
    refetchInterval: connection === 'polling' ? 5000 : false,
  })
  const reportDeletion = useEffectEvent(() => { if (onDeleted) onDeleted() })
  useEffect(() => {
    if (enabled && !deleted) return connect(reportDeletion)
  }, [connect, deleted, enabled])
  const { attachment } = state
  const { canSend, tooLong } = validateDraft(state, 'file' in attachment)
  return {
    ...composer, canSend: canSend && !deleted && attachment.phase !== 'invalid' && attachment.phase !== 'uploading',
    tooLong, deleted, sending: delivery === 'sending',
    sendError: typeof delivery === 'object' ? delivery.error : undefined,
    roomId, send, pick, setReply, setDraft,
    messages: history.data ?? emptyHistory, loaded: history.data !== undefined,
    loadError: history.error ? history.error.message : '', retry: () => void history.refetch(),
  }
}

export type RoomChat = ReturnType<typeof useRoomChat>

export function useMessageActions(roomId: string, id: string, own: boolean, content: string, close: () => void) {
  const client = useQueryClient()
  const receipts = useQuery({
    queryKey: ['room', roomId, 'receipts', id],
    queryFn: () => liveApi.receipts(roomId, id),
    enabled: own,
  })
  const change = useMutation({
    mutationFn: (action: 'edit' | 'delete' | 'read') => liveApi.changeMessage(roomId, id, action, content),
    onSuccess: async (_, action) => {
      const queryKey = groupHistoryKey(roomId)
      if (action !== 'read') {
        await client.cancelQueries({ queryKey })
        client.setQueryData<LiveMessage[]>(queryKey, old => old && (action === 'delete'
          ? old.filter(m => m.id !== id)
          : old.map(m => m.id === id ? { ...m, content: content.trim(), mentions: undefined } : m)))
        void client.invalidateQueries({ queryKey })
      }
      void client.invalidateQueries({ queryKey: ['notifications'] })
      close()
    },
  })
  return { receipts, change }
}
