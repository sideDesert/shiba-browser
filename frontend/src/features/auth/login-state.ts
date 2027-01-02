import { isInvitePath, isRoomId } from '../../lib/identifiers'

const loginMessages = {
  cancelled: 'Google sign-in was cancelled. You can try again.',
  expired: 'Your sign-in request expired. Start again to continue.',
  unavailable: 'Shiba couldn’t complete sign-in. Please try again.',
} as const

export type LoginIssue = keyof typeof loginMessages
export type LoginSearch = { error?: LoginIssue; next?: string }

export function roomDestination(value: unknown) {
  if (typeof value !== 'string') return undefined
  if (value === '/?app=lounge' || value === '/?app=radio') return value
  if (isInvitePath(value)) return value
  const prefix = '/rooms/'
  const chat = '?chat=true'
  const path = value.toLowerCase()
  if (!path.startsWith(prefix)) return undefined
  const openChat = path.endsWith(chat)
  const id = openChat ? value.slice(prefix.length, -chat.length) : value.slice(prefix.length)
  return isRoomId(id) ? prefix + id + (openChat ? chat : '') : undefined
}

export function readLoginSearch(search: Record<string, unknown>): LoginSearch {
  const error = search.error
  return {
    error: error === 'cancelled' || error === 'expired' || error === 'unavailable' ? error : undefined,
    next: roomDestination(search.next),
  }
}

export function loginMessage(issue: LoginIssue) {
  return loginMessages[issue]
}
