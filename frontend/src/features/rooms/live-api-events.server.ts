type ServerWebSocket = new (url: URL, options: { headers: Record<string, string> }) => WebSocket

const topics = new Map<string, string>()
for (const [topic, events] of Object.entries({
  messages: ['message_new', 'message_edit', 'message_delete'],
  browser: ['call_started', 'call_ended', 'browser_started', 'browser_stopped', 'participant_muted', 'participant_joined', 'participant_left', 'screening_changed'],
  membership: ['membership_changed', 'master_transferred', 'member_left'],
  'room-deleted': ['chatroom_deleted', 'access_revoked'],
})) for (const event of events) topics.set(event, 'data: ' + topic + '\n\n')

export function roomEventStream(roomId: string, access: string, signal: AbortSignal) {
  const url = new URL('/ws', process.env.SHIBA_API_URL || 'http://127.0.0.1:8080')
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const NodeSocket = WebSocket as typeof WebSocket & ServerWebSocket
  const socket = new NodeSocket(url, { headers: { Authorization: 'Bearer ' + access } })
  const encode = new TextEncoder()
  const send = (type: 'subscribe' | 'unsubscribe') => socket.send(JSON.stringify({ type, chatroom_id: roomId }))
  let cancelStream: () => void

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let phase: 'connecting' | 'subscribing' | 'live' | 'closed' = 'connecting'
      const write = (text: string) => controller.enqueue(encode.encode(text))
      const handshakeDeadline = setTimeout(() => close(), 10_000)
      const sessionDeadline = setTimeout(() => close(), 5 * 60_000)
      const heartbeat = setInterval(() => write(': keepalive\n\n'), 20_000)
      const close = () => finish(false)
      cancelStream = () => finish(true)
      function finish(cancelled: boolean) {
        if (phase === 'closed') return
        phase = 'closed'
        clearInterval(heartbeat)
        clearTimeout(handshakeDeadline)
        clearTimeout(sessionDeadline)
        signal.removeEventListener('abort', close)
        if (socket.readyState === WebSocket.OPEN) send('unsubscribe')
        if (socket.readyState < WebSocket.CLOSING) socket.close()
        if (!cancelled) controller.close()
      }
      socket.onclose = close
      socket.onerror = close
      socket.onopen = () => {
        if (phase !== 'connecting') return
        phase = 'subscribing'
        send('subscribe')
      }
      socket.onmessage = ({ data }) => {
        if (phase === 'closed' || typeof data !== 'string') return
        try {
          const sent = new Set<string>()
          for (const line of data.split('\n')) {
            const event = JSON.parse(line)
            if (event.type === 'error') return close()
            if (!event.data || event.data.chatroom_id !== roomId) continue
            if (phase === 'subscribing' && event.type === 'subscribed') {
              phase = 'live'
              clearTimeout(handshakeDeadline)
              write('data: ready\n\n')
            } else if (phase === 'live') {
              const frame = topics.get(event.type)
              if (frame && !sent.has(frame)) {
                sent.add(frame)
                write(frame)
              }
              if (event.type === 'chatroom_deleted' || event.type === 'access_revoked') return close()
            }
          }
        } catch {
          close()
        }
      }
      write('retry: 3000\n\n')
      signal.addEventListener('abort', close, { once: true })
      if (signal.aborted) close()
    },
    cancel: () => cancelStream(),
  })
  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'private, no-store',
      'X-Accel-Buffering': 'no',
    },
  })
}
