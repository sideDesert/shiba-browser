import { useEffect, useId, useState, type KeyboardEvent, type RefObject } from 'react'
import { Avatar } from '../../../components/ui/avatar'
import { Button } from '../../../components/ui/button'
import { liveApi } from '../live-api'
import type { RoomChat } from './room-chat'

type Member = Awaited<ReturnType<typeof liveApi.roomMembers>>[number]

export function useMentionPicker(chat: RoomChat, composer: RefObject<HTMLTextAreaElement | null>, ownId?: string) {
  const id = useId()
  const [caret, setCaret] = useState(-1)
  const [index, setIndex] = useState(0)
  const [members, setMembers] = useState<Member[]>()
  const [failed, setFailed] = useState(false)
  const match = chat.roomId && caret >= 0 && chat.draft.slice(0, caret).match(/(?:^|\s)@([^@\n]*)$/u)
  const term = match ? match[1] : undefined
  const active = term !== undefined && chat.mentions.length < 32
  useEffect(() => {
    if (!active || !chat.roomId) return
    const controller = new AbortController()
    setMembers(undefined)
    setFailed(false)
    liveApi.roomMembers(chat.roomId, controller.signal).then(result => {
      if (!controller.signal.aborted) setMembers(result)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [active, chat.roomId])
  const options = active ? members?.filter(person => person.id !== ownId &&
    person.name.toLowerCase().startsWith(term.toLowerCase())).slice(0, 8) ?? [] : []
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
    composer.current?.focus({ preventScroll: true })
    requestAnimationFrame(() => composer.current?.setSelectionRange(before.length, before.length))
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
    document.getElementById(id + next)?.scrollIntoView({ block: 'nearest' })
    return true
  }
  const popup = options.length ? <div id={id} className="mention-picker" role="listbox" aria-label="Mention a member">
    {options.map((person, i) => <Button type="button" variant="ghost" tabIndex={-1} key={person.id}
      id={id + i} role="option" aria-selected={i === current} onMouseDown={e => e.preventDefault()}
      onClick={() => choose(person)}>
      <Avatar name={person.name} variant="message" colorKey={person.id} src={person.portrait}/>{person.name}
    </Button>)}
  </div> : active && failed ? <span role="status">Couldn’t load members.</span> : null
  return { popup, update, keyDown, dismiss: () => setCaret(-1),
    controls: options.length ? id : undefined, selected: options.length ? id + current : undefined }
}
