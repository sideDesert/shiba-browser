import type { Tool, Request } from '../../application/lounge/aqua/parts'

export type Page = 'Direct call' | 'Call or screen' | 'My icon' | 'Room settings' | Tool | 'Invite' | 'Add friends' | 'Members' | 'Create room' | 'Join room'
  | { kind: 'request'; request: Request } | { kind: 'info'; id: string }
type Selection = { kind: 'group' | 'direct'; id: string }
type Navigation = { routeId?: string; selected?: Selection; page?: Page; trail?: Page[]; finding?: string }
type Event =
  | { type: 'route'; id?: string }
  | { type: 'choose'; selected?: Selection }
  | { type: 'sheet'; page?: Page }
  | { type: 'back' }
  | { type: 'search'; key?: string }

export function loungeNavigation(state: Navigation, event: Event): Navigation {
  switch (event.type) {
    case 'route':
      return event.id ? { routeId: event.id, selected: { kind: 'group', id: event.id } }
        : { ...state, routeId: undefined }
    case 'choose':
      return { routeId: state.routeId, selected: event.selected }
    case 'sheet':
      return { ...state, page: event.page, trail: state.page && event.page ? [...(state.trail ?? []), state.page] : undefined }
    case 'back':
      return { ...state, page: state.trail && state.trail.at(-1), trail: state.trail && state.trail.slice(0, -1) }
    case 'search':
      return { ...state, finding: event.key, page: undefined, trail: undefined }
  }
}
