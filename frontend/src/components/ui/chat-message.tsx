import type { ReactNode } from 'react'
import './chat-message.css'

type ChatMessageProps = {
  size?: 'inline'
  author?: string
  avatar?: ReactNode
  own?: boolean
  time?: string
  dateTime?: string
  variant?: 'bubble' | 'plain'
  children: ReactNode
}

export function ChatMessage({ size, author, avatar, own, time, dateTime, variant = 'bubble', children }: ChatMessageProps) {
  return <article className="shiba-chat-message" data-size={size} data-variant={variant} data-own={own || undefined}>
    {avatar}
    <div className="shiba-message-body">
      <div className="shiba-message-byline">
        {author && <strong>{author}</strong>}{time && <time dateTime={dateTime}>{time}</time>}
      </div>
      <p>{children}</p>
    </div>
  </article>
}
