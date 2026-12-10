import { useId, useRef, useState, useSyncExternalStore } from 'react'
import { createStickToBottom } from '@ui-sdk/core'
import { Button } from '@ui-sdk/react/button'
import { Textarea } from '@ui-sdk/react/textarea'
import { ArrowDownIcon, ArrowUpIcon, ChatRoundLineIcon } from '@solar-icons/react/linear'
import type { LiveMessage } from '../live-api'
import { exceedsMessageLimit, type RoomChat } from './room-chat'

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const calendar = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function ChatMessage({ message, day, own }: { message: LiveMessage; day: string | null; own: boolean }) {
  const [failedImage, setFailedImage] = useState<string>()
  const author = message.author.trim() || 'Room member'
  const initials = Array.from(author).filter((letter, index, letters) => letter.trim() && (index === 0 || !letters[index - 1].trim())).slice(0, 2).join('')
  const hue = Array.from(message.userId).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 4
  const time = new Date(message.createdAt)
  return (
    <li data-own={own || undefined} className="room-chat-entry [&+.room-chat-entry]:mt-[13px]">
      {day && <div className="room-chat-date flex items-center gap-[9px] m-[12px_0] [color:var(--muted)] text-[10px] tracking-[.025em]
        [&::after]:[content:''] [&::after]:h-[1px] [&::after]:[flex:1] [&::after]:[background:var(--rim)]
        [&::after]:opacity-60">{day}</div>}
      <div className="room-chat-message grid grid-cols-[28px_minmax(0,_1fr)] gap-2">
        <span aria-hidden="true" className="room-chat-avatar grid place-items-center w-7 h-7 rounded-[var(--room-radius)] text-[10px] font-bold
        tracking-[.02em] [background:#f5ceb3] [color:#51382e] [&[data-hue='1']]:[color:#473a56]
        [&[data-hue='1']]:[background:#dfcde6] [&[data-hue='2']]:[color:#354943]
        [&[data-hue='2']]:[background:#c8dbcb] [&[data-hue='3']]:[color:#35475d]
        [&[data-hue='3']]:[background:#c9d8ed]" data-hue={hue}>
          {message.portrait && message.portrait !== failedImage
            ? <img className="size-full rounded-[inherit] object-cover" src={message.portrait} alt="" referrerPolicy="no-referrer"
                loading="lazy" onError={() => setFailedImage(message.portrait)} /> : initials}
        </span>
        <div className="room-chat-message-body min-w-0 [&_p]:m-[2px_0_0] [&_p]:max-w-[70ch] [&_p]:leading-[1.45]
        [&_p]:whitespace-pre-wrap [&_p]:[overflow-wrap:anywhere]">
          <div className="room-chat-byline flex items-baseline gap-2 leading-[1.25] [&_time]:[flex:none] [&_time]:text-[10px]
        [&_time]:[color:var(--muted)] [&_time]:tabular-nums">
            <span className="room-chat-author [overflow-wrap:anywhere] font-[650] text-[12px]">{author}</span>
            <time dateTime={message.createdAt}>{clock.format(time)}</time>
          </div>
          <p>{message.content}</p>
        </div>
      </div>
    </li>
  )
}

function connectionLabel(chat: RoomChat) {
  if (chat.preview) return 'Preview'
  if (chat.loadError) return 'Sync issue'
  if (!chat.loaded) return 'Connecting'
  return chat.connected ? 'Live' : 'Polling'
}

export function ChatPane({ chat, compact, ownUserId }: { chat: RoomChat; compact?: boolean; ownUserId?: string }) {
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
        [color:var(--text)] text-[13px] [&_button:focus-visible]:[outline:2px_solid_var(--text)]
        [&_button:focus-visible]:[outline-offset:2px] [&_.room-chat-jump]:inline-flex
        [&_.room-chat-jump]:items-center [&_.room-chat-jump]:gap-1 [&_.room-chat-jump]:p-[4px_8px]
        [&_.room-chat-jump]:[border:1px_solid_var(--rim)] [&_.room-chat-jump]:rounded-[var(--room-radius)]
        [&_.room-chat-jump]:[background:var(--workbench)] [&_.room-chat-jump]:[color:var(--text)]
        [&_.room-chat-jump]:[font:inherit] [&_.room-chat-jump]:text-[12px] [&_.room-chat-jump]:cursor-pointer" aria-labelledby={compact ? undefined : title}>
      {!compact && <header className="room-chat-header flex items-center justify-between [flex:none] gap-2 p-[10px_13px]
        [border-bottom:1px_solid_var(--rim)] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-[7px] [&_h2]:m-0
        [&_h2]:text-[13px] [&_h2]:font-[650] [&_svg]:[color:var(--muted)]">
        <h2 id={title}><ChatRoundLineIcon size={17} aria-hidden="true" />Room chat</h2>
        <span className="room-chat-status flex items-center gap-[7px] [color:var(--muted)] text-[11px]
        [&[data-live='true']::before]:w-[6px] [&[data-live='true']::before]:h-[6px]
        [&[data-live='true']::before]:rounded-[50%]
        [&[data-live='true']::before]:[background:light-dark(#406c4d,_#a9d5aa)]
        [&[data-live='true']::before]:[content:'']" data-live={chat.connected && !chat.loadError} role="status">
          {connectionLabel(chat)}
        </span>
      </header>}
      <div className="room-chat-thread [flex:1] relative min-h-0">
        <div
          ref={connectScroll}
          className="room-chat-scroll h-full overflow-auto [overscroll-behavior:contain] [scrollbar-width:thin]
        [scrollbar-color:var(--rim)_transparent] p-[0_13px_14px]
        [&:focus-visible]:[outline:2px_solid_var(--muted)] [&:focus-visible]:[outline-offset:-2px] [&_ol]:m-0
        [&_ol]:p-0 [&_ol]:[list-style:none]"
          role="log"
          aria-label="Room messages"
          aria-live="polite"
          aria-relevant="additions"
          tabIndex={0}
        >
          {chat.messages.length > 0 ? (
            <ol>
              {chat.messages.map((message, index) => {
                const day = calendar.format(new Date(message.createdAt))
                const previous = chat.messages[index - 1]
                const showDay = !previous || day !== calendar.format(new Date(previous.createdAt))
                return <ChatMessage key={message.id} message={message} day={showDay ? day : null} own={ownUserId === message.userId} />
              })}
            </ol>
          ) : (
            <p className="room-chat-empty m-[16px_0] [color:var(--muted)]">
              {chat.loaded ? 'No messages yet. Say hello.' : chat.loadError ? 'Chat history unavailable.' : 'Loading messages…'}
            </p>
          )}
        </div>
        {scroll.unseen && (
          <Button type="button" className="room-chat-jump absolute bottom-[2px] [inset-inline-end:10px]" onClick={() => follow.scrollToBottom()}>
            <ArrowDownIcon size={14} aria-hidden="true" />Latest messages
          </Button>
        )}
      </div>
      {chat.loadError && (
        <div className="room-chat-error [&_button]:inline-flex [&_button]:items-center [&_button]:gap-1 [&_button]:p-[4px_8px]
        [&_button]:[border:1px_solid_var(--rim)] [&_button]:rounded-[var(--room-radius)]
        [&_button]:[background:var(--workbench)] [&_button]:[color:var(--text)] [&_button]:[font:inherit]
        [&_button]:text-[12px] [&_button]:cursor-pointer m-0 p-[5px_10px] [color:var(--text)] text-[12px]
        [overflow-wrap:anywhere] flex items-center gap-2" role="status">
          <span>{chat.loadError}</span>
          <Button type="button" onClick={chat.retry}>Retry</Button>
        </div>
      )}
      <form className="room-chat-footer [flex:none] m-0 p-[8px_10px_10px]" onSubmit={event => { event.preventDefault(); void submit() }}>
        <div className="room-chat-composer flex items-end gap-[6px]
        rounded-control-group border-[color-mix(in_srgb,_var(--rim)_76%,_var(--text))] [--surface-padding:--spacing(1)]
        [background:color-mix(in_srgb,_var(--workbench)_95%,_var(--secondary))]
        [&:focus-within]:[outline:2px_solid_var(--muted)] [&:focus-within]:[outline-offset:1px]
        [&_textarea]:[flex:1] [&_textarea]:w-full [&_textarea]:min-w-0 [&_textarea]:min-h-[28px]
        [&_textarea]:max-h-[96px] [&_textarea]:[border:0]
        [&_textarea]:[background:transparent] [&_textarea]:[box-shadow:none] [&_textarea]:[outline:none]
        [&_textarea]:[color:var(--text)] [&_textarea]:p-[5px_4px] [&_textarea]:[resize:none]
        [&_textarea]:[font:inherit] [&_textarea]:leading-[18px] [&_textarea::placeholder]:[color:var(--muted)]
        [&_.room-chat-send]:[flex:none] [&_.room-chat-send]:grid [&_.room-chat-send]:place-items-center
        [&_.room-chat-send]:w-7 [&_.room-chat-send]:min-w-[28px] [&_.room-chat-send]:h-7 [&_.room-chat-send]:p-0
        [&_.room-chat-send]:[border:0] [&_.room-chat-send]:rounded-inset
        [&_.room-chat-send]:[color:#281c2a] [&_.room-chat-send]:[background:var(--accent)]
        [&_.room-chat-send]:cursor-pointer [&_.room-chat-send:disabled]:opacity-100
        [&_.room-chat-send:disabled]:[background:color-mix(in_srgb,_var(--workbench)_78%,_var(--muted))]
        [&_.room-chat-send:disabled]:[color:var(--muted)] [&_.room-chat-send:disabled]:cursor-default
        [&_.room-chat-send:enabled:active]:[transform:translateY(1px)]
        [@media(pointer:coarse)]:[&_textarea]:text-[16px] [@media(pointer:coarse)]:[&_.room-chat-send]:w-9
        [@media(pointer:coarse)]:[&_.room-chat-send]:h-9">
          <Textarea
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
          />
          <Button type="submit" className="room-chat-send" disabled={!canSend} aria-label="Send message" title="Send message">
            <ArrowUpIcon size={17} aria-hidden="true" />
          </Button>
        </div>
        <span className="sr-only" id={hint}>Enter to send. Shift and Enter for a new line.</span>
        {tooLong && <p className="room-chat-feedback m-0 p-[5px_10px] [color:var(--text)] text-[12px] [overflow-wrap:anywhere]" role="alert" id={lengthError}>Shorten your message to 4,000 UTF-8 bytes.</p>}
        {chat.sendError && <p className="room-chat-feedback m-0 p-[5px_10px] [color:var(--text)] text-[12px] [overflow-wrap:anywhere]" role="alert">{chat.sendError}</p>}
      </form>
    </section>
  )
}
