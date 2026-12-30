import { Session } from '../../../lib/session'
import { z } from 'zod'
import { pictureError } from '../../../shared/picture'
import { type Query, type QueryClient, focusManager, replaceEqualDeep, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react'
import { liveApi, type LiveMessage } from '../live-api'
import type { Mention } from '../room-contracts'
import { activeCall, directHistoryKey, moderation, roomList, roomMembers } from '../room-queries'
import { prepareMessage, validateDraft, type Composer } from './outgoing'
import { moveMentions } from './mentions'

export type ChatKey = `${'group' | 'direct'}:${string}`

type TextDraft = Pick<Composer, 'draft' | 'mentions' | 'reply'>
type ChatState = Composer & {
  pendingText?: string
  queued: number
  failedText?: TextDraft & { error: string }
  connection: 'detached' | 'polling' | 'connected' | 'deleted'
  attachment:
    | { phase: 'empty' }
    | { phase: 'invalid'; issue: string }
    | { phase: 'selected'; file: File; uploadedId?: string }
    | { phase: 'uploading'; file: File; controller: AbortController }
    | { phase: 'failed'; file: File; issue: string }
}

const maxWaiting = 3
function preview(text: string) {
  return text.toLowerCase().includes('[image:') ? undefined : Array.from(text).slice(0, 48).join('')
}

const historyPollInterval = 5000
const activeDirectInterval = 1000
const recentDirectInterval = 2000
const idleDirectInterval = 3000
const emptyHistory: LiveMessage[] = []
const groupHistoryKey = (id: string) => ['room', id, 'history'] as const

function shareHistory(previous: unknown, next: unknown) {
  if (previous === next || !Array.isArray(previous) || !Array.isArray(next)) return next
  const existing: LiveMessage[] = previous
  const received: LiveMessage[] = next
  let byId: Map<string, LiveMessage> | undefined
  let unchanged = existing.length === received.length
  const rows = received.map((message, index) => {
    const current = existing[index]
    if (message === current) return current
    if (current && current.id !== message.id) byId ??= new Map(existing.map(row => [row.id, row]))
    const prior = byId ? byId.get(message.id) : current
    const row = prior ? replaceEqualDeep(prior, message) : message
    if (row !== current) unchanged = false
    return row
  })
  return unchanged ? existing : rows
}

type HistoryEntry = LiveMessage | { id: string; is_deleted: true }

function submillisecond(time: string) {
  const dot = time.indexOf('.')
  if (dot < 0) return 0
  let end = dot + 1
  while (time[end] >= '0' && time[end] <= '9') end++
  return Number(time.slice(dot + 4, end).padEnd(6, '0').slice(0, 6))
}

function mergeMessages(existing: LiveMessage[], received: HistoryEntry[]) {
  if (!received.length) return existing
  const offset = existing.length - received.length
  if (offset >= 0 && received.every((entry, i): entry is LiveMessage =>
    !('is_deleted' in entry) && entry.id === existing[offset + i].id && entry.createdAt === existing[offset + i].createdAt)) {
    return offset ? [...existing.slice(0, offset), ...received] : received
  }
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
    .sort((a, b) => a.time - b.time ||
      submillisecond(a.message.createdAt) - submillisecond(b.message.createdAt) ||
      a.message.id.localeCompare(b.message.id))
    .map(entry => entry.message)
}

function historyQuery<T extends HistoryEntry>(key: (id: string) => readonly string[]) {
  const pages = new WeakMap<LiveMessage[], T[]>()
  return (client: QueryClient, id: string, read: (id: string, signal: AbortSignal, previous?: T[]) => Promise<T[]>) => {
    const queryKey = key(id)
    return {
      queryKey,
      async queryFn({ signal }: { signal: AbortSignal }) {
        const cached = client.getQueryData<LiveMessage[]>(queryKey)
        const previous = cached && pages.get(cached)
        const received = await read(id, signal, previous)
        signal.throwIfAborted()
        const current = client.getQueryData<LiveMessage[]>(queryKey) ?? []
        if (received === previous) return current
        const merged = mergeMessages(current, received)
        pages.set(merged, received)
        return merged
      },
      structuralSharing(previous: unknown, next: unknown) {
        const shared = shareHistory(previous, next)
        if (Array.isArray(next) && Array.isArray(shared) && shared !== next) {
          const page = pages.get(next)
          if (page) pages.set(shared, page)
        }
        return shared
      },
    }
  }
}

const groupHistory = historyQuery<HistoryEntry>(groupHistoryKey)
const directHistory = historyQuery<LiveMessage>(directHistoryKey)

const initial: ChatState = {
  draft: '', mentions: [], queued: 0, delivery: 'idle', connection: 'detached', attachment: { phase: 'empty' },
}
export type DraftSessions = Map<ChatKey, ChatSession>
export function openChat(key: ChatKey, client: QueryClient, drafts: DraftSessions) {
  return drafts.get(key) ?? new ChatSession(client, key, drafts)
}

function composerControls(state: ChatState, previous?: ComposerControls) {
  const { delivery, connection, attachment, failedText, pendingText, queued, reply } = state
  const waiting = delivery === 'sending' && attachment.phase === 'empty' && queued < maxWaiting
  const { canSend, tooLong } = validateDraft(waiting ? { ...state, delivery: 'idle' } : state, 'file' in attachment)
  const enabled = canSend && connection !== 'deleted' && !failedText && attachment.phase !== 'invalid' && attachment.phase !== 'uploading'
  const sending = delivery === 'sending'
  const sendError = typeof delivery === 'object' ? delivery.error : undefined
  if (previous && previous.attachment === attachment && previous.failedText === failedText &&
    previous.pendingText === pendingText && previous.queued === queued && previous.reply === reply &&
    previous.canSend === enabled && previous.tooLong === tooLong && previous.sending === sending && previous.sendError === sendError) return previous
  return { attachment, failedText, pendingText, queued, reply, canSend: enabled, tooLong, sending, sendError }
}

type ComposerControls = Pick<ChatState, 'attachment' | 'failedText' | 'pendingText' | 'queued' | 'reply'> & {
  canSend: boolean; tooLong: boolean; sending: boolean; sendError?: string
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
    this.target = target
    this.roomId = group ? target : undefined
    this.post = group ? liveApi.send : liveApi.directSend
    const read = liveApi.directHistory
    this.history = group ? groupHistory(client, target, liveApi.history)
      : directHistory(client, target, async (id, signal, previous) => {
        try {
          const page = await read(id, signal, previous)
          const latest = page.at(-1)
          const prior = previous && previous.at(-1)
          if (!signal.aborted && latest && latest.userId === id && (!prior || latest.id !== prior.id)) {
            this.lastActivity = Date.now()
          }
          return page
        } finally {
          if (!signal.aborted) this.lastRead = Date.now()
        }
      })
  }

  private waiting: { text: TextDraft; resolve: (sent: boolean) => void }[] = []
  private editVersion = 0
  private buttons = composerControls(initial)
  private subscribed = false
  private lastActivity = 0
  private lastRead = 0
  private nextCatchUp = 0

  pollInterval = (query?: Pick<Query, 'state'>) => {
    if (this.roomId || query && query.state.status === 'error') return historyPollInterval
    if (query && query.state.fetchStatus === 'fetching') return false
    const now = Date.now()
    const idle = now - this.lastActivity
    const cadence = idle < 6000 ? activeDirectInterval : idle < 30_000 ? recentDirectInterval : idleDirectInterval
    return this.lastRead ? Math.max(100, this.lastRead + cadence - now) : cadence
  }

  private catchUp() {
    if (this.state.connection !== 'polling' || !focusManager.isFocused()) return
    const now = Date.now()
    if (this.nextCatchUp && now < Math.max(this.nextCatchUp, this.lastRead + activeDirectInterval)) return
    this.nextCatchUp = now + activeDirectInterval
    void this.client.refetchQueries({ queryKey: this.history.queryKey, exact: true, type: 'active' }, { cancelRefetch: false })
  }

  controls = () => this.buttons
  draft = () => this.state.draft
  snapshot = this.getSnapshot
  connection = () => this.state.connection
  get deleted() { return this.state.connection === 'deleted' }

  protected transition(next: ChatState) {
    if (this.deleted) return false
    this.buttons = composerControls(next, this.buttons)
    const { connection, draft, reply, delivery, attachment } = next
    const empty = !draft && !reply && !next.failedText && delivery !== 'sending' && !('file' in attachment)
    if (connection !== 'deleted' && (connection !== 'detached' || !empty)) this.drafts.set(this.key, this)
    else if (this.drafts.get(this.key) === this) this.drafts.delete(this.key)
  }

  discard() {
    for (const item of this.waiting.splice(0)) item.resolve(false)
    const { attachment } = this.state
    if (attachment.phase === 'uploading') attachment.controller.abort()
    this.update({ ...initial, connection: 'deleted', reply: undefined, failedText: undefined, pendingText: undefined })
  }

  private readonly views = new Set<{ onDeleted?: () => void }>()
  private disconnect?: () => void

  connect = (onDeleted?: () => void) => {
    if (this.deleted) return
    const view = { onDeleted }
    this.views.add(view)
    if (this.views.size === 1) this.disconnect = this.attach()
    return () => {
      if (!this.views.delete(view) || this.views.size) return
      const stop = this.disconnect
      this.disconnect = undefined
      if (stop) stop()
    }
  }

  private attach() {
    this.update({ connection: 'polling' })
    const detach = () => { this.update({ connection: 'detached' }) }
    const { client, target, history: { queryKey } } = this
    if (!this.roomId) {
      this.lastActivity = Date.now()
      return detach
    }
    let opening = !this.subscribed
    this.subscribed = true
    let detached = false
    const closed = () => detached || this.deleted
    const cache = client.getQueryCache()
    const queued = new Map<Query, ReturnType<typeof setTimeout>>()
    function clear(query: Query) {
      clearTimeout(queued.get(query))
      queued.delete(query)
    }
    function refresh(query: Query) {
      clear(query)
      if (closed() || cache.get(query.queryHash) !== query) return
      if (query.state.fetchStatus === 'fetching' && query.state.data === undefined && query.isActive()) void query.cancel({ revert: true })
      void client.invalidateQueries({ queryKey: query.queryKey, exact: true })
    }
    function invalidate(key: readonly string[], event: 'ready' | 'browser' | 'membership' | 'messages') {
      for (const query of cache.findAll({ queryKey: key })) {
        const pending = query.state.fetchStatus === 'fetching' && query.promise
        const immediate = event === 'browser' || (event === 'ready' && (!opening || query.state.data !== undefined))
        if (!pending || immediate) {
          refresh(query)
          continue
        }
        if (queued.has(query)) continue
        const catchUp = () => {
          if (queued.get(query) !== deadline) return
          if (query.state.fetchStatus === 'fetching' && query.promise !== pending) clear(query)
          else refresh(query)
        }
        const deadline = setTimeout(catchUp, historyPollInterval)
        queued.set(query, deadline)
        void pending.then(catchUp, catchUp)
      }
    }
    let settlePresence: ReturnType<typeof setTimeout> | undefined
    const stop = liveApi.subscribe(target, change => {
      if (closed()) return
      if (change === 'room-deleted') {
        this.discard()
        client.removeQueries({ queryKey: ['room', target] })
        for (const { onDeleted } of this.views) if (onDeleted) return onDeleted()
        return
      }
      if (change === 'offline') {
        opening = false
        return this.update({ connection: 'polling' })
      }
      if (change === 'ready') this.update({ connection: 'connected' })
      if (change === 'browser') {
        clearTimeout(settlePresence)
        settlePresence = setTimeout(() => {
          if (closed()) return
          void client.refetchQueries({ queryKey: roomList.queryKey, type: 'active' }, { cancelRefetch: false })
          void client.refetchQueries({ queryKey: activeCall(target).queryKey, type: 'active' }, { cancelRefetch: false })
        }, 1200)
      }
      if (change === 'messages' || change === 'ready') invalidate(queryKey, change)
      if (change === 'browser' || change === 'ready') {
        invalidate(activeCall(target).queryKey, 'browser')
        invalidate(moderation(target).queryKey, 'browser')
      }
      if (change === 'membership' || change === 'ready') invalidate(roomMembers(target).queryKey, change)
      invalidate(change === 'messages' ? ['notifications'] : roomList.queryKey, change)
      if (change === 'ready') opening = false
    })
    return () => {
      detached = true
      clearTimeout(settlePresence)
      for (const query of queued.keys()) clear(query)
      stop()
      detach()
    }
  }

  send = () => {
    if (!this.buttons.canSend) return Promise.resolve(false)
    const { delivery, draft, mentions, reply } = this.state
    if (delivery !== 'sending') return this.deliver(false)
    return new Promise<boolean>(resolve => {
      this.waiting.push({ text: { draft, mentions, reply }, resolve })
      this.update({ draft: '', mentions: [], reply: undefined, queued: this.waiting.length, pendingText: preview(draft.trim()) })
    })
  }
  retryText = () => this.deliver(true)
  discardText = () => {
    if (this.state.failedText && this.state.delivery !== 'sending') this.advance()
  }

  private advance() {
    const next = this.waiting.shift()
    if (next) void this.deliver(false, next.text).then(next.resolve)
    else this.update({ delivery: 'idle', failedText: undefined, pendingText: undefined, queued: 0 })
  }

  private async deliver(retry: boolean, queued?: TextDraft) {
    const { attachment, failedText, delivery } = this.state
    if (this.deleted || (!queued && retry !== !!failedText) || attachment.phase === 'uploading' || attachment.phase === 'invalid') return false
    const { draft, mentions, reply } = queued ?? failedText ?? this.state
    const text = { draft, mentions, reply }
    const outgoing = prepareMessage({ ...text, delivery: queued ? 'idle' : delivery }, 'file' in attachment)
    if (!outgoing) return false
    const { content, context, acknowledge } = outgoing
    const version = this.editVersion
    const image = 'file' in attachment
    this.update(image ? { delivery: 'sending' } : {
      delivery: 'sending', queued: this.waiting.length, failedText: retry ? failedText : undefined,
      pendingText: this.waiting.length ? this.state.pendingText : preview(content),
      ...(!retry && !queued && { draft: '', mentions: [], reply: undefined }),
    })
    let payload = content
    if (image) {
      const id = await this.uploadImage()
      if (!id || this.deleted) return false
      payload = (content ? content + ' ' : '') + '[image:' + id + ']'
    }
    let catchUp = false
    const { queryKey } = this.history
    const cache = this.client.getQueryCache()
    const query = cache.find({ queryKey, exact: true })
    try {
      const message = await Promise.resolve().then(() => this.deleted ? undefined : this.post(this.target, payload, context))
      if (!message || this.deleted) return false
      if (query && cache.get(query.queryHash) !== query) {
        this.discard()
        return false
      }
      const direct = !this.roomId && this.client.getQueryData<LiveMessage[]>(queryKey)
      const received = direct && direct.some(row => row.id === message.id)
      if (!this.roomId) this.lastActivity = Date.now()
      if (!received) {
        this.client.setQueryData<LiveMessage[]>(queryKey, old => mergeMessages(old ?? [], [message]))
        catchUp = !this.roomId
      }
      if (image) this.update({ ...acknowledge(this.state), attachment: initial.attachment })
      else this.advance()
    } catch (cause) {
      if (this.deleted) return false
      const error = cause instanceof Error ? cause.message : 'Message couldn’t be sent.'
      if (image) this.update({ delivery: { error } })
      else if (!retry && !queued && this.editVersion === version) this.update({ ...text, delivery: { error }, pendingText: undefined })
      else this.update({ failedText: { ...text, error }, delivery: 'idle', pendingText: undefined })
      return false
    }
    if (catchUp) this.catchUp()
    return true
  }

  private edit(changes: Partial<TextDraft>) {
    this.editVersion++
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
    if (this.state.failedText) return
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

export const ChatActivity = createContext<'live' | 'background' | 'preparing'>('live')

export function useRoomChat(key: ChatKey, drafts: DraftSessions, onDeleted?: (id: string) => void) {
  const activity = useContext(ChatActivity)
  const enabled = activity !== 'preparing'
  const client = useQueryClient()
  const [session] = useState(() => openChat(key, client, drafts))
  const { subscribe, connection, history: options, connect, roomId, setReply } = session
  const status = useSyncExternalStore(subscribe, connection, connection)
  const deleted = status === 'deleted'
  const history = useQuery({
    ...options,
    enabled: activity === 'live' && !deleted,
    refetchInterval: status === 'polling' ? session.pollInterval : false,
  })
  const reportDeletion = useEffectEvent(() => { if (onDeleted && roomId) onDeleted(roomId) })
  useEffect(() => {
    if (enabled && !deleted) return connect(reportDeletion)
  }, [connect, deleted, enabled])
  return {
    session, deleted, roomId, setReply,
    messages: enabled && history.data || emptyHistory, loaded: enabled && history.data !== undefined,
    loadError: history.error ? history.error.message : '', retry: () => void history.refetch(),
  }
}

export type RoomChat = ReturnType<typeof useRoomChat>

export function useComposer(session: RoomChat['session']) {
  const { subscribe, controls, retryText, discardText, pick, setReply } = session
  const state = useSyncExternalStore(subscribe, controls, controls)
  return { ...state, retryText, discardText, pick, setReply }
}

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
