import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

const Contents = memo(({ children }: { children: ReactNode; hold: boolean }) => <>{children}</>,
  (_, next) => next.hold)

export function Lobby({ className, watching, inert, children }: {
  className: string
  watching: boolean
  inert: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState(inert)
  useLayoutEffect(() => {
    if (!inert) return setHidden(false)
    const fade = ref.current && ref.current.getAnimations().find(a => a instanceof CSSTransition && a.transitionProperty === 'opacity')
    if (!fade) return setHidden(true)
    const done = () => setHidden(true)
    fade.addEventListener('finish', done)
    return () => fade.removeEventListener('finish', done)
  }, [inert])
  return <div ref={ref} className={className} inert={inert}>
    <Contents hold={watching && !hidden}>{children}</Contents>
  </div>
}
