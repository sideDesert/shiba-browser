import { useEffect, useState, useSyncExternalStore } from 'react'
import { liveApi, type LiveMessage } from '../live-api'

export type ChatPreview = {
  messages: LiveMessage[]
  send: (content: string, latest: LiveMessage | undefined) => LiveMessage
}

type ChatSource = string | ChatPreview | { peerId: string }

type ChatState = {
  messages: LiveMessage[]
  draft: string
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
    messages: preview ? source.messages : [], draft: '', sending: false,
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
      refresh = undefined
      if (stop) stop()
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', resume)
    }
  }

  async function send() {
    const draft = state.draft
    const content = draft.trim()
    if (!content || exceedsMessageLimit(content) || state.sending) return false
    update({ sending: true, sendError: '' })
    try {
      const message = preview
        ? source.send(content, state.messages.at(-1))
        : await (typeof source === 'string' ? liveApi.send(source, content) : liveApi.directSend(source.peerId, content))
      update({
        messages: mergeMessages(state.messages, [message]),
        draft: state.draft === draft ? '' : state.draft,
        sending: false,
      })
      return true
    } catch (error) {
      update({ sending: false, sendError: error instanceof Error ? error.message : 'Message couldn’t be sent.' })
      return false
    }
  }

  return {
    source,
    connect,
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setDraft: (draft: string) => update({ draft, sendError: '' }),
    retry: () => { if (refresh) { update({ loadError: '' }); return refresh() } },
    send,
  }
}

export function useRoomChat(source: ChatSource) {
  const [session, setSession] = useState(() => chatSession(source))
  if (session.source !== source) setSession(chatSession(source))
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot)
  useEffect(session.connect, [session])
  const key = typeof source === 'string' ? 'group:' + source : 'peerId' in source ? 'direct:' + source.peerId : undefined
  return { ...state, key, preview: typeof source !== 'string' && 'messages' in source, send: session.send, retry: session.retry, setDraft: session.setDraft }
}

export type RoomChat = ReturnType<typeof useRoomChat>
