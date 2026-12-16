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
  loaded: boolean
  connected: boolean
  loadError: string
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

function chatSession(source: ChatSource) {
  const preview = typeof source !== 'string' && 'messages' in source
  let state: ChatState = {
    messages: preview ? source.messages : [], draft: '', mentions: [], sending: false,
    loaded: preview, connected: false, loadError: '', sendError: '',
  }
  const listeners = new Set<() => void>()
  let refresh: (() => void) | undefined

  function update(changes: Partial<ChatState>) {
    state = { ...state, ...changes }
    for (const listener of listeners) listener()
  }

  function connect() {
    if (preview) return
    const remote = source
    const controller = new AbortController()
    let running = false
    let queued = false

    async function sync() {
      if (running) {
        queued = true
        return
      }
      running = true
      try {
        const messages = await (typeof remote === 'string' ? liveApi.history(remote, controller.signal)
          : liveApi.directHistory(remote.peerId, controller.signal))
        if (!controller.signal.aborted) {
          update({ messages: mergeMessages(state.messages, messages), loadError: '', loaded: true })
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          update({ loadError: error instanceof Error ? error.message : 'Couldn’t load messages.' })
        }
      } finally {
        running = false
        if (queued && !controller.signal.aborted) {
          queued = false
          void sync()
        }
      }
    }

    refresh = sync
    void sync()
    const stop = typeof source === 'string' && liveApi.subscribe(source, change => {
      if (change === 'messages') void sync()
    }, connected => {
      update({ connected })
      if (connected) void sync()
    })
    const poll = window.setInterval(() => {
      if (!state.connected && document.visibilityState === 'visible') void sync()
    }, 5000)
    const resume = () => {
      if (document.visibilityState === 'visible') void sync()
    }
    document.addEventListener('visibilitychange', resume)
    return () => {
      controller.abort()
      update({ connected: false, loaded: false, messages: [] })
      refresh = undefined
      if (stop) stop()
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', resume)
    }
  }

  async function send() {
    const { draft, reply, mentions } = state
    const trim = draft.length - draft.trimStart().length
    const context = {
      replyToId: reply?.id,
      mentions: mentions.length ? mentions.map(m => ({ ...m, start: m.start - trim })) : undefined,
    }
    const content = draft.trim()
    if (!content || exceedsMessageLimit(content) || state.sending) return false
    update({ sending: true, sendError: '' })
    try {
      const message = preview
        ? { ...source.send(content, state.messages.at(-1)), reply, mentions }
        : await (typeof source === 'string' ? liveApi.send(source, content, context) : liveApi.directSend(source.peerId, content, context))
      update({
        messages: mergeMessages(state.messages, [message]),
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
    retry: () => { if (refresh) { update({ loadError: '' }); return refresh() } },
    send,
  }
  return session
}

export type DraftSessions = Map<string, ReturnType<typeof chatSession>>

export function useRoomChat(source: ChatSource, drafts?: DraftSessions) {
  const key = typeof source === 'string' ? 'group:' + source : 'peerId' in source ? 'direct:' + source.peerId : undefined
  const [session, setSession] = useState(() => (key && drafts?.get(key)) || chatSession(source))
  if (session.source !== source && !drafts) setSession(chatSession(source))
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot)
  useEffect(session.connect, [session])
  useEffect(() => {
    if (!drafts || !key) return
    if ((!state.draft && !state.reply && !state.sending)) drafts.delete(key)
    else drafts.set(key, session)
  }, [drafts, key, session, state.draft, state.reply, state.sending])
  return { ...state, key, roomId: typeof source === 'string' ? source : undefined,
    preview: typeof source !== 'string' && 'messages' in source, send: session.send, retry: session.retry,
    setDraft: session.setDraft, setReply: session.setReply }
}

export type RoomChat = ReturnType<typeof useRoomChat>
