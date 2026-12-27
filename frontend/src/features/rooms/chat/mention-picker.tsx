import { ChatImage, imageAt } from './chat-image'
import { mentionOptions, mentionTerm } from './mentions'
import { useQuery } from '@tanstack/react-query'
import { roomMembers } from '../room-queries'
import { useId, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Row } from '../../../application/lounge/aqua/parts'
import { useIdentity } from '../../lounge/identity'
import type { GroupMember, LiveMessage } from '../room-contracts'
import type { RoomChat } from './room-chat'

export function useMentionPicker(chat: RoomChat['session'], composer: RefObject<HTMLTextAreaElement | HTMLInputElement | null>, ownId?: string) {
  const id = useId()
  const [picker, setPicker] = useState<{ caret: number; index: number }>()
  const dismiss = () => setPicker(undefined)
  const read = () => picker ? chat.snapshot() : undefined
  const state = useSyncExternalStore(chat.subscribe, read, read)
  const term = picker && state && state.mentions.length < 32 ? mentionTerm(state.draft, picker.caret) : undefined
  const active = term !== undefined
  const { data: members, isError: failed } = useQuery({
    ...roomMembers(chat.roomId ?? ''), enabled: active && !!chat.roomId, subscribed: active,
  })
  const options = active && members ? mentionOptions(members, term, ownId) : []
  const current = picker && picker.index < options.length ? picker.index : 0
  function update(value: string) {
    if (!chat.roomId) return
    if (!value.includes('@')) return picker && dismiss()
    const input = composer.current
    if (!input || input.selectionStart === null || input.selectionStart !== input.selectionEnd ||
      mentionTerm(value, input.selectionStart) === undefined) return picker && dismiss()
    setPicker({ caret: input.selectionStart, index: 0 })
  }
  function choose(person: GroupMember) {
    if (!picker || !state || term === undefined) return
    const { caret } = picker
    const start = caret - term.length - 1
    const before = state.draft.slice(0, start) + '@' + person.name + ' '
    chat.setDraft(before + state.draft.slice(caret), { start, userId: person.id, name: person.name })
    dismiss()
    if (composer.current) composer.current.focus({ preventScroll: true })
    requestAnimationFrame(() => { if (composer.current) composer.current.setSelectionRange(before.length, before.length) })
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) {
    if (event.key === 'Escape' && active) {
      event.preventDefault()
      event.stopPropagation()
      dismiss()
      return true
    }
    if (!picker || !options.length) return false
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
      event.preventDefault()
      choose(options[current])
      return true
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return false
    event.preventDefault()
    const next = (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
    setPicker({ ...picker, index: next })
    const option = document.getElementById(id + next)
    if (option) option.scrollIntoView({ block: 'nearest' })
    return true
  }
  const popup = options.length ? <div id={id} className={`
    mention-picker aqua-scroll absolute bottom-full inset-x-(--window-content-padding) max-h-[min(32dvh,230px)]
    grid overflow-auto overscroll-contain border border-(--lounge-rim) rounded-lg bg-(--lounge-surface) z-1000
    p-(--space-em-45)
  `} role="listbox" aria-label="Mention a member">
    <MentionRows id={id} options={options} current={current} choose={choose} />
  </div> : active && failed ? <span role="status">Couldn’t load members.</span> : null
  return { popup, update, keyDown, dismiss,
    controls: options.length ? id : undefined, selected: options.length ? id + current : undefined }
}

function MentionRows({ options, id, current, choose }: {
  options: GroupMember[]; id: string; current: number; choose: (person: GroupMember) => void
}) {
  const { icon } = useIdentity(options.map(p => p.id))
  return options.map((person, i) => <Row key={person.id} name={person.name} icon={icon(person.id)}
    optionId={id + i} active={i === current} click={() => choose(person)} />)
}

function isWord(c: string | undefined) {
  return c && (c === '_' || (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'))
}

export function MessageText({ message }: { message: LiveMessage }) {
  const parts: ReactNode[] = []
  function text(value: string, base: number) {
    let cursor = 0
    for (let i = 0; i < value.length; i++) {
      const id = imageAt(value, i)
      if (id) {
        parts.push(value.slice(cursor, i), <ChatImage key={id + ':' + (base + i)} id={id} />)
        cursor = i + 44
        i = cursor - 1
        continue
      }
      if (value[i] !== 'h' && value[i] !== 'H') continue
      if (value.slice(i, i + 8).toLowerCase() !== 'https://' || isWord(value[i - 1])) continue
      const start = i
      while (i + 1 < value.length && value[i + 1].trim()) i++
      const link = value.slice(start, i + 1)
      const url = URL.parse(link)
      if (!url || url.username || url.password) continue
      parts.push(value.slice(cursor, start),
        <a key={base + start} href={url.href} target="_blank" rel="noopener noreferrer">{link}</a>)
      cursor = i + 1
    }
    parts.push(value.slice(cursor))
  }
  let offset = 0
  for (const { start, name, userId } of message.mentions ?? []) {
    if (start < offset || !message.content.startsWith('@' + name, start)) continue
    text(message.content.slice(offset, start), offset)
    parts.push(<mark key={start} data-member={userId}>@{name}</mark>)
    offset = start + name.length + 1
  }
  text(message.content.slice(offset), offset)
  return <>{parts}</>
}
