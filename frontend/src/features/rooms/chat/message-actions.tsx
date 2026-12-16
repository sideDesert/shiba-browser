import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createMenuController, Menu, MenuContent, MenuItem } from '@ui-sdk/react/menu'
import { CopyIcon, ReplyIcon } from '@solar-icons/react/linear'
import { Button } from '../../../components/ui/button'
import type { LiveMessage } from '../live-api'

type Target = { message: LiveMessage; own: boolean }

export function useMessageActions(reply: (message: LiveMessage) => void) {
  const [controller] = useState(() => createMenuController<Target>())
  const [notice, notify] = useState('')
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => notify(''), 2500)
    return () => window.clearTimeout(timer)
  }, [notice])
  const [end, setEnd] = useState(false)
  function open(anchor: HTMLElement, target: Target) {
    setEnd(target.own)
    void controller.open({ anchor, payload: target })
  }
  const menu = <Menu controller={controller} onAction={action => {
    const message = controller.getPayload()?.message
    if (!message) return
    if (action === 'reply') reply(message)
    if (action === 'copy') {
      void copyText(message.content, notify)
    }
  }}>
    <MenuContent className="message-actions" aria-label="Message actions" side="bottom" align={end ? 'end' : 'start'} sideOffset={6} finalFocus="none">
      <MenuItem value="reply"><ReplyIcon size={17} aria-hidden="true"/>Reply</MenuItem>
      <MenuItem value="copy"><CopyIcon size={17} aria-hidden="true"/>Copy text</MenuItem>
    </MenuContent>
  </Menu>
  return { open, menu, reply, notice, notify }
}

async function copyText(content: string, notify: (text: string) => void) {
  try {
    await navigator.clipboard.writeText(content)
    notify('Message copied.')
  } catch { notify('Couldn’t copy the message.') }
}

export function ActionRow({ message, own, actions, children }: Target & {
  actions: ReturnType<typeof useMessageActions>
  children: ReactNode
}) {
  const timer = useRef<number | undefined>(undefined)
  const start = useRef({ x: 0, y: 0 })
  function cancel() { window.clearTimeout(timer.current) }
  useEffect(() => cancel, [])
  function show(element: HTMLElement) {
    cancel()
    actions.open(element.querySelector<HTMLElement>('.shiba-message-body') ?? element, { message, own })
  }
  return <div className="chat-action-row"
    onContextMenu={event => {
      if ((event.target as Element).closest('a,button')) return
      event.preventDefault()
      show(event.currentTarget)
    }}
    onPointerDown={event => {
      cancel()
      if (!event.isPrimary || event.button !== 0 || !(event.target as Element).closest('.shiba-message-body') ||
          (event.target as Element).closest('a,button')) return
      const element = event.currentTarget
      start.current = { x: event.clientX, y: event.clientY }
      timer.current = window.setTimeout(() => show(element), 450)
    }}
    onPointerMove={event => {
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 9) cancel()
    }}
    onPointerCancel={cancel} onPointerLeave={cancel} onPointerUp={cancel}>
    {children}
    <Button variant="ghost" iconOnly aria-label={'Reply to ' + message.author} className="message-reply"
      onClick={() => actions.reply(message)}
      onKeyDown={event => {
        if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
          event.preventDefault()
          show(event.currentTarget.parentElement!)
        }
      }}><ReplyIcon size={18} aria-hidden="true"/></Button>
  </div>
}

export function MessageText({ message }: { message: LiveMessage }) {
  const parts: ReactNode[] = []
  let offset = 0
  for (const { start, name, userId } of message.mentions ?? []) {
    if (start < offset || !message.content.startsWith('@' + name, start)) continue
    parts.push(message.content.slice(offset, start), <mark key={start} data-member={userId}>@{name}</mark>)
    offset = start + name.length + 1
  }
  return <>{parts}{message.content.slice(offset)}</>
}
