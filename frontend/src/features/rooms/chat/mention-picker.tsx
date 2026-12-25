import { mentionOptions, mentionTerm } from './mentions'
import { useQuery } from '@tanstack/react-query'
import { roomMembers } from '../room-queries'
import { useId, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../../application/lounge/aqua/icons'
import { useIdentity } from '../../lounge/identity'
import { Button } from '../../../components/ui/button'
import type { GroupMember, LiveMessage } from '../room-contracts'
import type { RoomChat } from './room-chat'

export function useMentionPicker(chat: RoomChat, composer: RefObject<HTMLTextAreaElement | HTMLInputElement | null>, ownId?: string) {
  const id = useId()
  const [picker, setPicker] = useState<{ caret: number; index: number }>()
  const dismiss = () => setPicker(undefined)
  const term = picker && chat.roomId ? mentionTerm(chat.draft, picker.caret) : undefined
  const active = term !== undefined && chat.mentions.length < 32
  const { data: members, isError: failed } = useQuery({
    ...roomMembers(chat.roomId ?? ''), enabled: active && !!chat.roomId,
  })
  const options = active && members ? mentionOptions(members, term, ownId) : []
  const { icon } = useIdentity(options.map(p => p.id))
  const current = picker && picker.index < options.length ? picker.index : 0
  function update() {
    const input = composer.current
    if (!input || input.selectionStart === null || input.selectionStart !== input.selectionEnd) return dismiss()
    setPicker({ caret: input.selectionStart, index: 0 })
  }
  function choose(person: GroupMember) {
    if (!picker || term === undefined) return
    const { caret } = picker
    const start = caret - term.length - 1
    const before = chat.draft.slice(0, start) + '@' + person.name + ' '
    chat.setDraft(before + chat.draft.slice(caret), { start, userId: person.id, name: person.name })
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
    mention-picker absolute bottom-full inset-x-(--window-content-padding) max-h-[min(32dvh,230px)]
    overflow-auto overscroll-contain border border-(--rim) rounded-lg bg-(--workbench) text-(--text) z-1000
    [&_button[data-slot]]:flex [&_button[data-slot]]:w-full [&_button[data-slot]]:justify-start
    [&_button[data-slot]]:items-center [&_button[data-slot]]:gap-(--space-8) [&_button[data-slot]]:rounded-md
    [&_button[data-slot]]:font-normal [&_button[data-slot]]:cursor-pointer
    [&_[aria-selected=true][data-slot]]:bg-(--selection-background)
  `} data-size="touch" role="listbox" aria-label="Mention a member">
    {options.map((person, i) => <Button type="button" variant="ghost" size="touch" tabIndex={-1} key={person.id}
      id={id + i} role="option" aria-selected={i === current} onMouseDown={e => e.preventDefault()}
      onClick={() => choose(person)}>
      <Icon name={icon(person.id)} />{person.name}
    </Button>)}
  </div> : active && failed ? <span role="status">Couldn’t load members.</span> : null
  return { popup, update, keyDown, dismiss,
    controls: options.length ? id : undefined, selected: options.length ? id + current : undefined }
}

function isWord(c: string | undefined) {
  return c && (c === '_' || (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'))
}

export function MessageText({ message }: { message: LiveMessage }) {
  const parts: ReactNode[] = []
  function text(value: string, base: number) {
    let cursor = 0
    for (let i = 0; i < value.length; i++) {
      if (value[i] === '[' && value.slice(i, i + 7).toLowerCase() === '[image:' && value[i + 43] === ']') {
        const id = value.slice(i + 7, i + 43)
        if (![...id].every(c => '0123456789abcdefABCDEF-'.includes(c))) continue
        parts.push(value.slice(cursor, i),
          <a key={base + i} href={'/api/attachments?id=' + id} target="_blank" rel="noopener noreferrer">View private image</a>)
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
