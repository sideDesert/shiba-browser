import { DraftImage, imageSummary } from '../../../features/rooms/chat/chat-image'
import { aqua } from './styles'
import { memo, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { createChatScroll } from './chat-scroll'
import { MessageLog } from '../../../components/ui/message-log'
import type { Reading } from '../../../features/desktop/use-notifications'
import { useComposer, useMessageActions, useRoomChat, type ChatKey, type DraftSessions, type RoomChat } from '../../../features/rooms/chat/room-chat'
import { MessageText, useMentionPicker } from '../../../features/rooms/chat/mention-picker'
import { readCallInvite, type CallInvite } from '../../../features/rooms/call-invite'
import { isInvitePath } from '../../../lib/identifiers'
import { PictureFile } from '../../../components/ui/photo-input'
import { ReplyIcon, CloseIcon, MenuDotsIcon, PaperclipIcon } from '@solar-icons/react/linear'
import { Icon, type IconName } from './icons'
import type { LiveMessage } from '../../../features/rooms/room-contracts'
import { useIdentity } from '../../../features/lounge/identity'
import { Input } from '../../../components/ui/input'
import { DangerAction, SheetActions, SheetConfirm } from './sheets'
import { compactField, Key, searchField } from './parts'
import { Reveal } from './reveal'

const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' })

type Sender = Pick<LiveMessage, 'author' | 'userId'>
const author = (message: Sender, userId?: string) =>
  message.userId === userId ? 'You' : message.author.trim() || 'Room member'

function quote(message: NonNullable<LiveMessage['reply']>, userId?: string) {
  return <>{author(message, userId)} · {message.deleted ? 'Message deleted' : imageSummary(message.content)}</>
}

type ThreadProps = { acceptCall?: (invite: CallInvite) => void; roomId?: string; userId?: string; setReply: RoomChat['setReply']; input: RefObject<HTMLInputElement | null> }

function keepDraftFocus(input: ThreadProps['input']) {
  function keep(event: React.MouseEvent) {
    if (event.button === 0 && input.current && document.activeElement === input.current) event.preventDefault()
  }
  return { onPointerDown: keep, onMouseDown: keep }
}

export const Message = memo(function Message({ message, previous, icon, acceptCall, input, userId, setReply, roomId }: ThreadProps & {
  message: LiveMessage; previous?: string; icon: IconName
}) {
  const [expanded, setExpanded] = useState(false)
  const time = new Date(message.createdAt)
  const divider = !previous || new Date(previous).toDateString() !== time.toDateString()
  const from = author(message, userId)
  const invite = URL.parse(message.content)
  const call = !roomId && typeof window !== 'undefined' && invite && invite.origin === window.location.origin && readCallInvite(invite)
  const invitation = typeof window !== 'undefined' && invite && invite.origin === window.location.origin &&
    isInvitePath(invite.pathname) && invite.href === invite.origin + invite.pathname
  return <div data-message-id={message.id}>
    {divider && <div className={aqua.date}>{date.format(time)}</div>}
    <div className={aqua.line}>
      <Icon name={icon} />
      <div className={aqua.bubble} data-own={message.userId === userId}>
        {message.reply && <blockquote>{quote(message.reply, userId)}</blockquote>}
        <b>{from}:</b> {call && acceptCall ? message.userId === userId ? 'Call invitation sent' :
          <Key size="compact" onClick={() => acceptCall(call)}>{'code' in call ? 'Join room and call' : 'Join call'}</Key>
          : invitation ? <a href={invite.pathname}>Open room invitation</a> : <MessageText message={message} />}
      </div>
      <Key size="messageAction" aria-label={'Reply to ' + from} {...keepDraftFocus(input)} onClick={() => {
        setReply(message)
        if (input.current) input.current.focus({ preventScroll: true })
      }}><ReplyIcon size={14} aria-hidden /></Key>
      {roomId && <Key size="messageAction" aria-label="Message options" {...keepDraftFocus(input)} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <MenuDotsIcon size={14} aria-hidden />
      </Key>}
      <time>{clock.format(time)}</time>
    </div>
    {roomId && expanded && <MessageOptions input={input} roomId={roomId} message={message} own={userId === message.userId} close={() => setExpanded(false)} />}
  </div>
})

export const History = memo(function History({ messages, ...thread }: ThreadProps & { messages: LiveMessage[] }) {
  const { icon } = useIdentity(messages.map(m => m.userId))
  return messages.map((message, index) => <Message key={message.id} {...thread}
    message={message} previous={index ? messages[index - 1].createdAt : undefined} icon={icon(message.userId)} />)
})

export const LiveChat = memo(function LiveChat({ source, userId, drafts, onDeleted, finding, closeSearch, report, acceptCall }: {
  acceptCall?: ThreadProps['acceptCall']
  report?: (reading?: Reading) => void
  finding: boolean
  closeSearch: () => void
  source: ChatKey
  userId?: string
  drafts: DraftSessions
  onDeleted?: (id: string) => void
}) {
  const chat = useRoomChat(source, drafts, onDeleted)
  const [{ query, index }, search] = useState({ query: '', index: 0 })
  const setIndex = (index: number) => search({ query, index })
  const term = finding && query.trim().toLowerCase()
  const hits = term ? chat.messages.filter(m => (m.author + ' ' + m.content).toLowerCase().includes(term)) : []
  const hit = hits[hits.length - 1 - index]
  const hitId = hit && hit.id
  const input = useRef<HTMLInputElement>(null)
  const [follow] = useState(createChatScroll)
  const [connect] = useState(() => (node: HTMLDivElement | null) => {
    if (node) return follow.connect(node)
  })
  const scroll = useSyncExternalStore(follow.subscribe, follow.get, follow.get)
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!hitId) return
    const target = container.current && container.current.querySelector<HTMLElement>('[data-message-id="' + CSS.escape(hitId) + '"]')
    if (!target) return
    target.scrollIntoView({ block: 'center' })
    target.animate([{ opacity: 0.4 }, { opacity: 1 }], 350)
  }, [hitId])
  const reading = scroll.atBottom && !chat.deleted && chat.loaded
  const latest = chat.messages.at(-1)
  const latestId = latest && latest.id
  const [seen, setSeen] = useState(latestId)
  useEffect(() => {
    if (reading) setSeen(latestId)
  }, [reading, latestId])
  const reportVisibility = useEffectEvent(() => {
    const node = container.current
    if (!report || !reading || !node) return
    report(document.hidden || node.closest('[inert], [hidden]') ? undefined : { key: source, messages: chat.messages })
  })
  useEffect(() => {
    const node = container.current
    if (!report || !reading || !node) return
    const update = () => reportVisibility()
    const observer = new MutationObserver(update)
    for (let parent = node.parentElement; parent; parent = parent.parentElement)
      observer.observe(parent, { attributeFilter: ['inert', 'hidden'] })
    document.addEventListener('visibilitychange', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      observer.disconnect()
      report(undefined)
    }
  }, [report, reading])
  useEffect(() => { reportVisibility() }, [report, reading, source, chat.messages])
  return <div className={aqua.chat} ref={container}>
    <MessageLog label="Messages" className={aqua.log + ' relative'} ref={chat.messages.length ? connect : undefined} tabIndex={0}>
      <History acceptCall={acceptCall} roomId={chat.roomId} messages={chat.messages} setReply={chat.setReply} userId={userId} input={input} />
      {!chat.messages.length && !chat.loadError && <div className={aqua.date}>{chat.loaded ? 'Start a conversation' : 'Loading messages…'}</div>}
    </MessageLog>
    {chat.deleted ? <div role="status">This room was deleted.</div> :
      <Composer session={chat.session} input={input} userId={userId} follow={follow}>
        {finding && <div className="col-span-full" onKeyDown={event => {
          if (event.key === 'Escape') { event.stopPropagation(); closeSearch() }
          if (event.key === 'Enter') {
            event.preventDefault()
            if (hits.length) setIndex((index + 1) % hits.length)
          }
        }}>
          <Input autoFocus {...searchField}
            aria-label="Search this chat" placeholder="Search loaded messages or names" value={query}
            onValueChange={value => search({ query: value, index: 0 })} />
          <div className={aqua.actions}>
            <span role="status">{hits.length ? (index + 1) + '/' + hits.length : term ? 'No matches' : ''}</span>
            <Key size="compact" disabled={index + 1 >= hits.length} onClick={() => setIndex(index + 1)}>Older</Key>
            <Key size="compact" disabled={!index} onClick={() => setIndex(index - 1)}>Newer</Key>
            <Key size="compact" onClick={closeSearch}>Done</Key>
          </div>
        </div>}
        {scroll.unseen && latestId && latestId !== seen && <div className="col-span-full"><Key onClick={() => follow.scrollToBottom()}>Latest messages</Key></div>}
        {chat.loadError && <div className="col-span-full flex flex-wrap items-center justify-center gap-(--space-em-50) text-center" role="alert">{chat.loadError} <Key onClick={chat.retry}>Retry</Key></div>}
      </Composer>}
  </div>
})

type ComposerProps = {
  session: RoomChat['session']
  input: ThreadProps['input']
  userId?: string
  follow: ReturnType<typeof createChatScroll>
}

async function submitDraft(input: ComposerProps['input'], follow: ComposerProps['follow'], send: RoomChat['session']['send']) {
  if (input.current && document.activeElement !== input.current) input.current.focus({ preventScroll: true })
  const following = follow.get().following
  if (await send() && (!following || follow.get().following)) follow.scrollToBottom()
}

export function Composer({ children, ...props }: ComposerProps & { children: ReactNode }) {
  const { session, input, follow } = props
  return <form className={aqua.compose + ' relative'} onSubmit={event => {
    event.preventDefault()
    if (session.controls().canSend) void submitDraft(input, follow, session.send)
  }}>
    {children}
    <DraftControls {...props} />
  </form>
}

const DraftControls = memo(function DraftControls({ session, input, userId, follow }: ComposerProps) {
  const chat = useComposer(session)
  const retainFocus = keepDraftFocus(input)
  const picker = useMentionPicker(session, input, userId)
  const pickerFile = useRef<HTMLInputElement>(null)
  const { attachment } = chat
  const file = 'file' in attachment ? attachment.file : undefined
  const issue = 'issue' in attachment ? attachment.issue : undefined
  const uploading = attachment.phase === 'uploading'
  const waiting = chat.sending && !chat.canSend
  function cancel() {
    chat.setReply()
    if (input.current) input.current.focus({ preventScroll: true })
  }
  const error = chat.tooLong ? file ? 'Shorten your caption to send this photo.' : 'Shorten your message to 4,000 UTF-8 bytes.' : chat.sendError
  return <>
    {file && <DraftImage file={file} uploading={uploading} sending={chat.sending} remove={() => chat.pick()} />}
    {issue && <div className="col-span-full flex items-center justify-between gap-1" role="alert">
      {issue}
      {!file && <Key size="icon" aria-label="Dismiss image error" onClick={() => chat.pick()}><CloseIcon size={14} aria-hidden /></Key>}
    </div>}
    {error && <div className="col-span-full" role="alert">{error}</div>}
    {chat.failedText && !chat.sending && <div className="col-span-full flex flex-wrap items-center gap-1 min-w-0">
      <div role="alert" className="min-w-0 flex-1 max-h-[3lh] overflow-auto whitespace-pre-wrap wrap-anywhere">
        {chat.failedText.error} “{chat.failedText.draft}”{chat.queued > 0 && ' · ' + chat.queued + ' queued'}
      </div>
      <Key size="compact" aria-label="Retry message" {...retainFocus} onClick={() => void submitDraft(input, follow, chat.retryText)}>Retry</Key>
      <Key size="compact" aria-label="Discard message" {...retainFocus} onClick={() => {
        chat.discardText()
        if (input.current) input.current.focus({ preventScroll: true })
      }}>Discard</Key>
    </div>}
    {chat.sending && <span role="status" className="sr-only">{chat.queued ? chat.queued + ' queued' : 'Sending message…'}</span>}
    <Reveal className={aqua.replyMount}>
      {chat.reply && <div className={aqua.quote}>
        <span>{quote(chat.reply, userId)}</span>
        <Key size="icon" aria-label="Cancel reply" {...retainFocus} onClick={cancel}>
          <CloseIcon size={14} aria-hidden />
        </Key>
      </div>}
    </Reveal>
    {picker.popup}
    <DraftField session={session} input={input} chat={chat} picker={picker} cancel={cancel} />
    <PictureFile ref={pickerFile} onFile={chat.pick} />
    <Key size="attach" aria-label="Attach image" disabled={uploading || chat.sending || !!chat.failedText}
      onClick={() => { if (pickerFile.current) pickerFile.current.click() }}>
      <PaperclipIcon size={18} aria-hidden />
    </Key>
    <Key size="send" primary type="submit" aria-label="Send" {...retainFocus} aria-busy={chat.sending || undefined} disabled={!chat.canSend}
      onTouchEndCapture={event => {
        if (!chat.canSend && input.current === document.activeElement) event.preventDefault()
      }}>
      <span className="relative">
        <span className={waiting ? 'invisible' : undefined}>Send</span>
        <span className={waiting ? 'absolute inset-0' : 'absolute inset-0 invisible'}>…</span>
      </span>
    </Key>
  </>
})

function DraftField({ session, input, chat, picker, cancel }: Pick<ComposerProps, 'session' | 'input'> & {
  chat: ReturnType<typeof useComposer>
  picker: ReturnType<typeof useMentionPicker>
  cancel: () => void
}) {
  const draft = useSyncExternalStore(session.subscribe, session.draft, session.draft)
  const file = 'file' in chat.attachment
  const action = chat.queued ? 'Queued' : 'Sending'
  const pending = chat.pendingText ? action + ' “' + chat.pendingText + '”' : action + ' message…'
  return <Input ref={input} aria-label="Message" placeholder={file ? 'Add a caption…' : chat.sending ? pending : 'Write a message…'} {...compactField} data-field-size="message"
    value={draft} onValueChange={value => { session.setDraft(value); picker.update(value) }}
    onPaste={(event: React.ClipboardEvent<HTMLInputElement>) => {
      const image = Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'))
      if (!image || chat.sending || chat.failedText) return
      event.preventDefault()
      chat.pick(image)
    }}
    onClick={() => picker.update(draft)} onBlur={picker.dismiss} aria-controls={picker.controls}
    aria-activedescendant={picker.selected} aria-invalid={chat.tooLong || undefined}
    onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || picker.keyDown(event)) return
      if (event.key === 'Escape' && chat.reply) {
        event.preventDefault()
        event.stopPropagation()
        cancel()
      }
    }} />
}

export function MessageOptions({ roomId, message, own, close, input }: {
  input: ThreadProps['input']
  roomId: string; message: LiveMessage; own: boolean; close: () => void
}) {
  const [mode, setMode] = useState<'edit' | 'delete'>()
  const [content, setContent] = useState(message.content)
  const { receipts, change } = useMessageActions(roomId, message.id, own, content, close)
  const busy = change.isPending
  return <div {...(!mode && keepDraftFocus(input))} className="aq-options grid min-w-0 gap-(--space-em-45) py-(--space-em-50) text-center">
    {mode === 'delete' ? <SheetConfirm label="Delete for everyone" busy={busy} cancel={close}
      confirm={() => change.mutate('delete')}>Delete this message for everyone?</SheetConfirm> : <>
      {mode === 'edit' ? <Input {...searchField} autoFocus aria-label="Edit message"
        value={content} onValueChange={setContent} disabled={busy} />
        : own && receipts.data !== undefined && <span className={aqua.caption}>Read by {receipts.data}</span>}
      <SheetActions>
        {mode === 'edit' ? <Key disabled={busy || !content.trim()} onClick={() => change.mutate('edit')}>Save message</Key>
          : own ? <>
            {receipts.isError && <Key onClick={() => void receipts.refetch()}>Retry receipts</Key>}
            {!message.content.toLowerCase().includes('[image:') && <Key onClick={() => setMode('edit')}>Edit message</Key>}
            <DangerAction onClick={() => setMode('delete')}>Delete message</DangerAction>
          </> : <Key disabled={busy} onClick={() => change.mutate('read')}>Mark as read</Key>}
        <Key disabled={busy} onClick={close}>Cancel</Key>
      </SheetActions>
    </>}
    {change.error && <p role="alert">{change.error.message}</p>}
  </div>
}
