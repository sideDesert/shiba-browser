import { DraftImage, imageSummary } from '../../../features/rooms/chat/chat-image'
import { aqua } from './styles'
import { memo, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { createStickToBottom } from '@ui-sdk/core'
import { MessageLog } from '../../../components/ui/message-log'
import type { Reading } from '../../../features/desktop/use-notifications'
import { useMessageActions, useRoomChat, type ChatKey, type DraftSessions, type RoomChat } from '../../../features/rooms/chat/room-chat'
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

const Message = memo(function Message({ message, icon, acceptCall, input, userId, setReply, roomId }: ThreadProps & {
  message: LiveMessage; icon: IconName
}) {
  const [expanded, setExpanded] = useState(false)
  const from = author(message, userId)
  const invite = URL.parse(message.content)
  const call = !roomId && typeof window !== 'undefined' && invite && invite.origin === window.location.origin && readCallInvite(invite)
  const invitation = typeof window !== 'undefined' && invite && invite.origin === window.location.origin &&
    isInvitePath(invite.pathname) && invite.href === invite.origin + invite.pathname
  return <>
    <div className={aqua.line}>
      <Icon name={icon} />
      <div className={aqua.bubble} data-own={message.userId === userId}>
        {message.reply && <blockquote>{quote(message.reply, userId)}</blockquote>}
        <b>{from}:</b> {call && acceptCall ? message.userId === userId ? 'Call invitation sent' :
          <Key size="compact" onClick={() => acceptCall(call)}>{'code' in call ? 'Join room and call' : 'Join call'}</Key>
          : invitation ? <a href={invite.pathname}>Open room invitation</a> : <MessageText message={message} />}
      </div>
      <Key size="icon" aria-label={'Reply to ' + from} onClick={() => {
        setReply(message)
        if (input.current) input.current.focus({ preventScroll: true })
      }}><ReplyIcon size={16} aria-hidden /></Key>
      {roomId && <Key size="icon" aria-label="Message options" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <MenuDotsIcon size={16} aria-hidden />
      </Key>}
      <time>{clock.format(new Date(message.createdAt))}</time>
    </div>
    {roomId && expanded && <MessageOptions roomId={roomId} message={message} own={userId === message.userId} close={() => setExpanded(false)} />}
  </>
})

const History = memo(function History({ messages, ...thread }: ThreadProps & { messages: LiveMessage[] }) {
  const { icon } = useIdentity(messages.map(m => m.userId))
  let previous: string | undefined
  return messages.map(message => {
    const day = date.format(new Date(message.createdAt))
    const divider = previous !== day
    previous = day
    return <div key={message.id} data-message-id={message.id}>
      {divider && <div className={aqua.date}>{day}</div>}
      <Message {...thread} message={message} icon={icon(message.userId)} />
    </div>
  })
})

export function LiveChat({ source, userId, drafts, onDeleted, finding, closeSearch, report, acceptCall }: {
  acceptCall?: ThreadProps['acceptCall']
  report?: (reading?: Reading) => void
  finding: boolean
  closeSearch: () => void
  source: ChatKey
  userId?: string
  drafts: DraftSessions
  onDeleted?: () => void
}) {
  const chat = useRoomChat(source, drafts, onDeleted)
  const pickerFile = useRef<HTMLInputElement>(null)
  const { attachment } = chat
  const file = 'file' in attachment ? attachment.file : undefined
  const issue = 'issue' in attachment ? attachment.issue : undefined
  const uploading = attachment.phase === 'uploading'
  const [{ query, index }, search] = useState({ query: '', index: 0 })
  const setIndex = (index: number) => search({ query, index })
  const term = finding && query.trim().toLowerCase()
  const hits = term ? chat.messages.filter(m => (m.author + ' ' + m.content).toLowerCase().includes(term)) : []
  const hit = hits[hits.length - 1 - index]
  const hitId = hit && hit.id
  const input = useRef<HTMLInputElement>(null)
  const picker = useMentionPicker(chat, input, userId)
  const [follow] = useState(() => createStickToBottom())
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
  useEffect(() => {
    const node = container.current
    if (!report || !reading || !node) return
    const thread = { key: source, messages: chat.messages }
    const update = () => report(document.hidden || node.closest('[inert], [hidden]') ? undefined : thread)
    const observer = new MutationObserver(update)
    for (let parent = node.parentElement; parent; parent = parent.parentElement)
      observer.observe(parent, { attributeFilter: ['inert', 'hidden'] })
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      document.removeEventListener('visibilitychange', update)
      observer.disconnect()
      report(undefined)
    }
  }, [report, reading, source, chat.messages])
  function cancel() {
    chat.setReply()
    if (input.current) input.current.focus({ preventScroll: true })
  }
  async function submit() {
    if (input.current) input.current.focus({ preventScroll: true })
    if (await chat.send()) follow.scrollToBottom()
  }
  const error = chat.tooLong ? file ? 'Shorten your caption to send this photo.' : 'Shorten your message to 4,000 UTF-8 bytes.' : chat.sendError
  return <div className={aqua.chat} ref={container}>
    <MessageLog label="Messages" className={aqua.log} ref={chat.messages.length ? connect : undefined} tabIndex={0}>
      <History acceptCall={acceptCall} roomId={chat.roomId} messages={chat.messages} setReply={chat.setReply} userId={userId} input={input} />
      {!chat.messages.length && !chat.loadError && <div className={aqua.date}>{chat.loaded ? 'Start a conversation' : 'Loading messages…'}</div>}
    </MessageLog>
    {chat.deleted ? <div role="status">This room was deleted.</div> :
      <form className={aqua.compose + ' relative'} onSubmit={event => {
        event.preventDefault()
        if (chat.canSend) void submit()
      }}>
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
        {file && <DraftImage file={file} uploading={uploading} sending={chat.sending} remove={() => chat.pick()} />}
        {issue && <div className="col-span-full flex items-center justify-between gap-1" role="alert">
          {issue}
          {!file && <Key size="icon" aria-label="Dismiss image error" onClick={() => chat.pick()}><CloseIcon size={14} aria-hidden /></Key>}
        </div>}
        {scroll.unseen && <div className="col-span-full"><Key onClick={() => follow.scrollToBottom()}>Latest messages</Key></div>}
        {chat.loadError && <div className="col-span-full flex flex-wrap items-center justify-center gap-(--space-em-50) text-center" role="alert">{chat.loadError} <Key onClick={chat.retry}>Retry</Key></div>}
        {error && <div className="col-span-full" role="alert">{error}</div>}
        {chat.sending && <span role="status" className="sr-only">Sending message…</span>}
        <Reveal className={aqua.replyMount}>
          {chat.reply && <div className={aqua.quote}>
            <span>{quote(chat.reply, userId)}</span>
            <Key size="icon" aria-label="Cancel reply" onClick={cancel}>
              <CloseIcon size={14} aria-hidden />
            </Key>
          </div>}
        </Reveal>
        {picker.popup}
        <Input ref={input} aria-label="Message" placeholder={file ? 'Add a caption…' : 'Write a message…'} {...compactField} data-field-size="message"
          value={chat.draft} onValueChange={value => { chat.setDraft(value); picker.update() }}
          onPaste={(event: React.ClipboardEvent<HTMLInputElement>) => {
            const image = Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'))
            if (!image || chat.sending) return
            event.preventDefault()
            chat.pick(image)
          }}
          onClick={picker.update} onBlur={picker.dismiss} aria-controls={picker.controls}
          aria-activedescendant={picker.selected} aria-invalid={chat.tooLong || undefined}
          onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || picker.keyDown(event)) return
            if (event.key === 'Escape' && chat.reply) {
              event.preventDefault()
              event.stopPropagation()
              cancel()
            }
          }} />
        <PictureFile ref={pickerFile} onFile={chat.pick} />
        <Key size="icon" aria-label="Attach image" disabled={uploading || chat.sending}
          onClick={() => { if (pickerFile.current) pickerFile.current.click() }}>
          <PaperclipIcon size={18} aria-hidden />
        </Key>
        <Key primary type="submit" disabled={!chat.canSend}>Send</Key>
      </form>}
  </div>
}

function MessageOptions({ roomId, message, own, close }: {
  roomId: string; message: LiveMessage; own: boolean; close: () => void
}) {
  const [mode, setMode] = useState<'edit' | 'delete'>()
  const [content, setContent] = useState(message.content)
  const { receipts, change } = useMessageActions(roomId, message.id, own, content, close)
  const busy = change.isPending
  return <div className="aq-options grid min-w-0 gap-(--space-em-45) py-(--space-em-50) text-center">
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
