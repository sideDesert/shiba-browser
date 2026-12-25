export type Draft = { name: string; portrait?: string | File }

type AccountState =
  | { phase: 'editing'; changes?: Draft; notice?: string }
  | { phase: 'reading-image'; changes?: Draft }
  | { phase: 'confirming'; changes: Draft; destination: number }
  | { phase: 'saving'; changes: Draft; destination?: number }
  | { phase: 'signed-out' }

type Event =
  | { type: 'edit'; draft: Draft }
  | { type: 'leave'; destination: number }
  | { type: 'read-image' | 'clear' | 'discard' | 'save' | 'saved' | 'sign-out' | 'sign-in' }
  | { type: 'error'; message: string }

export const initialAccount: AccountState = { phase: 'editing' }

export function updateAccount(state: AccountState, event: Event): AccountState {
  switch (state.phase) {
    case 'signed-out':
      return event.type === 'sign-in' ? initialAccount : state
    case 'saving':
      if (event.type === 'saved') return { phase: 'editing', notice: 'Saved' }
      if (event.type === 'error') return { phase: 'editing', changes: state.changes, notice: event.message }
      return state
    case 'confirming':
      if (event.type === 'discard') return initialAccount
      if (event.type === 'leave') return { ...state, destination: event.destination }
      if (event.type === 'save') return { ...state, phase: 'saving' }
      if (event.type === 'clear') return { phase: 'editing', changes: state.changes }
      return state
    case 'editing':
      if (event.type === 'sign-out') return { phase: 'signed-out' }
      if (event.type === 'read-image') return { phase: 'reading-image', changes: state.changes }
      if (event.type === 'leave' && state.changes)
        return { phase: 'confirming', changes: state.changes, destination: event.destination }
      if (event.type === 'save' && state.changes) return { phase: 'saving', changes: state.changes }
      break
    case 'reading-image':
      break
  }
  if (event.type === 'edit') return { phase: 'editing', changes: event.draft }
  if (event.type === 'error') return { phase: 'editing', changes: state.changes, notice: event.message }
  if (event.type === 'clear') return { phase: 'editing', changes: state.changes }
  return state
}
