import { useReducer } from 'react'

export type AppWindow<Id extends string> = { id: Id; minimized: boolean; maximized: boolean }

type WindowAction<Id> = { type: 'open' | 'close' | 'minimize' | 'maximize'; id: Id }

export function updateWindows<Id extends string>(stack: AppWindow<Id>[], { type, id }: WindowAction<Id>) {
  const index = stack.findIndex(window => window.id === id)
  const current = stack[index]
  if (type === 'open') {
    if (current && index === stack.length - 1 && !current.minimized) return stack
    const next = stack.slice()
    if (current) next.splice(index, 1)
    next.push({ id, minimized: false, maximized: current ? current.maximized : false })
    return next
  }
  if (!current || (type === 'minimize' && current.minimized)) return stack
  const next = stack.slice()
  if (type === 'close') next.splice(index, 1)
  else if (type === 'minimize') next[index] = { ...current, minimized: true }
  else next[index] = { ...current, maximized: !current.maximized }
  return next
}

export function useWindowStack<Id extends string>(initial: readonly Id[]) {
  const [windows, dispatch] = useReducer(updateWindows<Id>, initial, ids =>
    ids.map(id => ({ id, minimized: false, maximized: false })))
  return {
    windows,
    active: windows.reduce<Id | undefined>((active, window) => window.minimized ? active : window.id, undefined),
    open: (id: Id) => dispatch({ type: 'open', id }),
    close: (id: Id) => dispatch({ type: 'close', id }),
    minimize: (id: Id) => dispatch({ type: 'minimize', id }),
    maximize: (id: Id) => dispatch({ type: 'maximize', id }),
  }
}
