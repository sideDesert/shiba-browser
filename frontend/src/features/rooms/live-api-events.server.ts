type ServerWebSocket = new (url: URL, options: { headers: Record<string, string> }) => WebSocket

export function roomEventStream(roomId: string, access: string, signal: AbortSignal) {
  const url = new URL('/ws', process.env.SHIBA_API_URL || 'http://127.0.0.1:8080')
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const NodeSocket = WebSocket as typeof WebSocket & ServerWebSocket
  const socket = new NodeSocket(url, { headers: { Authorization: 'Bearer ' + access } })
  const encode = new TextEncoder()
  let close = () => {}
  let cancelled = false

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let ended = false
      let subscribed = false
      const write = (text: string) => controller.enqueue(encode.encode(text))
      const handshakeDeadline = setTimeout(() => close(), 10_000)
      const sessionDeadline = setTimeout(() => close(), 5 * 60_000)
      const heartbeat = setInterval(() => write(': keepalive\n\n'), 20_000)
      close = () => {
        if (ended) return
        ended = true
        clearInterval(heartbeat)
        clearTimeout(handshakeDeadline)
        clearTimeout(sessionDeadline)
        signal.removeEventListener('abort', close)
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'unsubscribe', chatroom_id: roomId }))
        }
        if (socket.readyState < WebSocket.CLOSING) socket.close()
        if (!cancelled) controller.close()
      }
      socket.onclose = close
      socket.onerror = close
      socket.onopen = () => socket.send(JSON.stringify({ type: 'subscribe', chatroom_id: roomId }))
      socket.onmessage = ({ data }) => {
        if (ended || typeof data !== 'string') return
        try {
          for (const line of data.split('\n')) {
            const event = JSON.parse(line)
            if (event.type === 'error') return close()
            if (!event.data || event.data.chatroom_id !== roomId) continue
            if (event.type === 'subscribed') {
              subscribed = true
              clearTimeout(handshakeDeadline)
              write('data: ready\n\n')
            } else if (subscribed && ['message_new', 'message_edit', 'message_delete'].includes(event.type)) {
              write('data: messages\n\n')
            } else if (subscribed && ['call_started', 'call_ended', 'browser_started', 'browser_stopped'].includes(event.type)) {
              write('data: browser\n\n')
            } else if (subscribed && ['master_transferred', 'member_left'].includes(event.type)) {
              write('data: membership\n\n')
            } else if (subscribed && event.type === 'chatroom_deleted') {
              write('data: room-deleted\n\n')
              return close()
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
    cancel() {
      cancelled = true
      close()
    },
  })
  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'private, no-store',
      'X-Accel-Buffering': 'no',
    },
  })
}
