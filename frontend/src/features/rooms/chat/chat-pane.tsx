import { ChatMessage } from '../../../components/ui/chat-message'
import { MessageComposer, MessageLog } from '../../../components/ui/message-composer'
import { Feedback } from '../../../components/ui/feedback'
import { isInvitePath } from '../../../lib/identifiers'
import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createStickToBottom } from '@ui-sdk/core'
import { Avatar } from '../../../components/ui/avatar'
import { Button } from '../../../components/ui/button'
import { ArrowDownIcon, ChatRoundLineIcon } from '@solar-icons/react/linear'
import type { LiveMessage } from '../live-api'
import { exceedsMessageLimit, type RoomChat } from './room-chat'

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const calendar = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function MessageEntry({ message, day, own, bubble }: { message: LiveMessage; day: string | null; own: boolean; bubble: boolean }) {
  const author = message.author.trim() || 'Room member'
  const invite = URL.parse(message.content)
  const isRoomInvite = typeof window !== 'undefined' && invite && invite.origin === window.location.origin && isInvitePath(invite.pathname) && invite.href === invite.origin + invite.pathname
  const time = new Date(message.createdAt)
  return (
    <li data-own={own || undefined} className="room-chat-entry [&+.room-chat-entry]:mt-[13px]">
      {day && <div className="room-chat-date flex items-center gap-[9px] m-[12px_0] [color:var(--muted)] text-[10px] tracking-[.025em]
        [&::after]:[content:''] [&::after]:h-[1px] [&::after]:[flex:1] [&::after]:[background:var(--rim)]
        [&::after]:opacity-60">{day}</div>}
      <ChatMessage variant={bubble ? 'bubble' : 'plain'} author={author} time={clock.format(time)} dateTime={message.createdAt}
        own={own} avatar={(!bubble || !own) && <Avatar variant="message" name={author} src={message.portrait} colorKey={message.userId} />}>
        {isRoomInvite ? <a className="underline" href={invite.pathname}>Open room invitation</a> : message.content}
      </ChatMessage>
    </li>
  )
}

function connectionLabel(chat: RoomChat) {
  if (chat.preview) return 'Preview'
  if (chat.loadError) return 'Sync issue'
  if (!chat.loaded) return 'Connecting'
  return chat.connected ? 'Live' : 'Polling'
}

export function ChatPane({ chat, compact, ownUserId, action }: { chat: RoomChat; action?: ReactNode; compact?: boolean; ownUserId?: string }) {
  const title = useId()
  const hint = useId()
  const lengthError = useId()
  const composer = useRef<HTMLTextAreaElement>(null)
  const [follow] = useState(() => createStickToBottom())
  const [connectScroll] = useState(() => (element: HTMLDivElement | null) => {
    if (element) return follow.connect(element)
  })
  const scroll = useSyncExternalStore(follow.subscribe, follow.get, follow.get)
  const tooLong = exceedsMessageLimit(chat.draft)
  const canSend = !!chat.draft.trim() && !tooLong && !chat.sending

  async function submit() {
    if (await chat.send()) {
      follow.scrollToBottom()
      if (composer.current && composer.current.form && composer.current.form.contains(document.activeElement)) composer.current.focus({ preventScroll: true })
    }
  }

  return (
    <section className="room-chat-pane flex flex-col min-w-0 min-h-0 h-full overflow-hidden [background:var(--workbench)]
        [color:var(--text)] text-[13px]" aria-labelledby={compact ? undefined : title}>
      {!compact && <header className="room-chat-header flex items-center justify-between [flex:none] gap-2 p-[10px_13px]
        [border-bottom:1px_solid_var(--rim)] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-[7px] [&_h2]:m-0
        [&_h2]:text-[13px] [&_h2]:font-[650] [&_svg]:[color:var(--muted)]">
        <h2 id={title}><ChatRoundLineIcon size={17} aria-hidden="true" />Room chat</h2>
        {action}
        <Feedback className="room-chat-status flex items-center gap-[7px] [color:var(--muted)] text-[11px]
        [&[data-live='true']::before]:w-[6px] [&[data-live='true']::before]:h-[6px]
        [&[data-live='true']::before]:rounded-[50%]
        [&[data-live='true']::before]:[background:light-dark(#406c4d,_#a9d5aa)]
        [&[data-live='true']::before]:[content:'']" data-live={chat.connected && !chat.loadError} as="span">
          {connectionLabel(chat)}
        </Feedback>
      </header>}
      <div className="room-chat-thread [flex:1] relative min-h-0">
        <MessageLog
          ref={connectScroll}
          className="room-chat-scroll h-full overflow-auto [overscroll-behavior:contain] [scrollbar-width:thin]
        [scrollbar-color:var(--rim)_transparent] p-[0_13px_14px]
        [&:focus-visible]:[outline:2px_solid_var(--muted)] [&:focus-visible]:[outline-offset:-2px] [&_ol]:m-0
        [&_ol]:p-0 [&_ol]:[list-style:none]"
          label="Room messages"
          tabIndex={0}
        >
          {chat.messages.length > 0 ? (
            <ol>
              {chat.messages.map((message, index) => {
                const day = calendar.format(new Date(message.createdAt))
                const previous = chat.messages[index - 1]
                const showDay = !previous || day !== calendar.format(new Date(previous.createdAt))
                return <MessageEntry bubble={Boolean(compact)} key={message.id} message={message} day={showDay ? day : null} own={ownUserId === message.userId} />
              })}
            </ol>
          ) : (
            <p className="room-chat-empty m-[16px_0] [color:var(--muted)]">
              {chat.loaded ? 'No messages yet. Say hello.' : chat.loadError ? 'Chat history unavailable.' : 'Loading messages…'}
            </p>
          )}
        </MessageLog>
        {scroll.unseen && (
          <Button type="button" className="absolute bottom-[2px] [inset-inline-end:10px]" onClick={() => follow.scrollToBottom()}>
            <ArrowDownIcon size={14} aria-hidden="true" />Latest messages
          </Button>
        )}
      </div>
      {chat.loadError && (
        <Feedback className="room-chat-error m-0 p-[5px_10px] [color:var(--text)] text-xs wrap-anywhere flex items-center gap-2" as="div">
          <span>{chat.loadError}</span>
          <Button type="button" onClick={chat.retry}>Retry</Button>
        </Feedback>
      )}
      <form className="room-chat-footer [flex:none] m-0 p-[8px_10px_10px]" onSubmit={event => { event.preventDefault(); void submit() }}>
        <MessageComposer multiline
            ref={composer}
            autoResize
            rows={1}
            name="message"
            aria-label="Message"
            aria-describedby={tooLong ? lengthError : hint}
            aria-invalid={tooLong || undefined}
            value={chat.draft}
            onValueChange={chat.setDraft}
            placeholder="Write a message…"
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
              event.preventDefault()
              if (canSend && event.currentTarget.form) event.currentTarget.form.requestSubmit()
            }}
          canSend={canSend} />
        <span className="sr-only" id={hint}>Enter to send. Shift and Enter for a new line.</span>
        {tooLong && <Feedback className="room-chat-feedback m-0 p-[5px_10px] [color:var(--text)] text-[12px] [overflow-wrap:anywhere]" tone="error" id={lengthError}>Shorten your message to 4,000 UTF-8 bytes.</Feedback>}
        {chat.sendError && <Feedback className="room-chat-feedback m-0 p-[5px_10px] [color:var(--text)] text-[12px] [overflow-wrap:anywhere]" tone="error">{chat.sendError}</Feedback>}
      </form>
    </section>
  )
}
