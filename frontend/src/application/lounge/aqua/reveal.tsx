import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

type Presence = { phase: 'hidden' } | { phase: 'visible' | 'exiting'; content: ReactNode }

export function Reveal({ children, className }: { children: ReactNode; className: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<Presence>({ phase: 'hidden' })
  if (children && (state.phase !== 'visible' || state.content !== children))
    setState({ phase: 'visible', content: children })
  else if (!children && state.phase === 'visible')
    setState({ phase: 'exiting', content: state.content })

  useLayoutEffect(() => {
    if (state.phase !== 'exiting' || !host.current) return
    const finish = () => setState(current => current === state ? { phase: 'hidden' } : current)
    const transitions = host.current.getAnimations()
    if (!transitions.length) return finish()
    void Promise.allSettled(transitions.map(t => t.finished)).then(finish)
  }, [state])

  return state.phase === 'hidden' ? null :
    <div className={className} ref={host} inert={state.phase === 'exiting'}>{state.content}</div>
}
