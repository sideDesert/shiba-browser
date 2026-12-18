import { mentionTerm } from './mentions'
import { useQuery } from '@tanstack/react-query'
import { roomMembers } from '../use-live-room-list'
import { useId, useState, type KeyboardEvent, type RefObject } from 'react'
import { Avatar } from '../../../components/ui/avatar'
import { Button } from '../../../components/ui/button'
import { liveApi } from '../live-api'
import type { RoomChat } from './room-chat'

type Member = Awaited<ReturnType<typeof liveApi.roomMembers>>[number]

export function useMentionPicker(chat: RoomChat, composer: RefObject<HTMLTextAreaElement | null>, ownId?: string) {
  const id = useId()
  const [caret, setCaret] = useState(-1)
  const [index, setIndex] = useState(0)
  const term = chat.roomId ? mentionTerm(chat.draft, caret) : undefined
  const active = term !== undefined && chat.mentions.length < 32
  const { data: members, isError: failed } = useQuery({
    ...roomMembers(chat.roomId ?? ''), enabled: active && !!chat.roomId,
  })
  const options = active && members ? members.filter(person => person.id !== ownId &&
    person.name.toLowerCase().startsWith(term.toLowerCase())).slice(0, 8) : []
  const current = index < options.length ? index : 0
  function update() {
    const input = composer.current
    setCaret(input && input.selectionStart === input.selectionEnd ? input.selectionStart : -1)
    setIndex(0)
  }
  function choose(person: Member) {
    if (term === undefined) return
    const start = caret - term.length - 1
    const before = chat.draft.slice(0, start) + '@' + person.name + ' '
    chat.setDraft(before + chat.draft.slice(caret), { start, userId: person.id, name: person.name })
    setCaret(-1)
    if (composer.current) composer.current.focus({ preventScroll: true })
    requestAnimationFrame(() => { if (composer.current) composer.current.setSelectionRange(before.length, before.length) })
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape' && active) {
      event.preventDefault()
      event.stopPropagation()
      setCaret(-1)
      return true
    }
    if (!options.length) return false
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
      event.preventDefault()
      choose(options[current])
      return true
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return false
    event.preventDefault()
    const next = (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
    setIndex(next)
    const option = document.getElementById(id + next)
    if (option) option.scrollIntoView({ block: 'nearest' })
    return true
  }
  const popup = options.length ? <div id={id} className="mention-picker" data-size="touch" role="listbox" aria-label="Mention a member">
    {options.map((person, i) => <Button type="button" variant="ghost" size="touch" tabIndex={-1} key={person.id}
      id={id + i} role="option" aria-selected={i === current} onMouseDown={e => e.preventDefault()}
      onClick={() => choose(person)}>
      <Avatar name={person.name} variant="message" colorKey={person.id} src={person.portrait}/>{person.name}
    </Button>)}
  </div> : active && failed ? <span role="status">Couldn’t load members.</span> : null
  return { popup, update, keyDown, dismiss: () => setCaret(-1),
    controls: options.length ? id : undefined, selected: options.length ? id + current : undefined }
}
