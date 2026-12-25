import { observeSize } from '../../../lib/observe-size'
import { usePanelDrag } from '../panel-drag'
import { aqua } from './styles'
import { Button } from '../../../components/ui/button'
import { ChatRoundLineIcon, CloseIcon } from '@solar-icons/react/linear'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { RailButton } from './parts'

export function Frame({ watching = false, children, screen }: {
  watching?: boolean
  children: ReactNode
  screen?: ReactNode
}) {
  const [showing, setShowing] = useState(watching)
  useEffect(() => {
    if (showing === watching) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setShowing(watching)
    const frame = requestAnimationFrame(() => setShowing(watching))
    return () => cancelAnimationFrame(frame)
  }, [watching, showing])
  return (
    <div className={aqua.unit}>
      <div className={aqua.case} data-screening={showing}>
        {(screen || !watching) && <div className={aqua.lobby} inert={showing}>{children}</div>}
        {(screen || watching) && (
          <div className={aqua.theatre} inert={!showing}>
            {screen ?? children}
          </div>
        )}
      </div>
    </div>
  )
}
export function FloatingChat({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const [position, set] = useState({ x: 1, y: 1 })
  const drag = usePanelDrag(set)
  const x = position.x * 100 + '%',
    y = position.y * 100 + '%'
  return (
    <div className={aqua.floatSlot} style={{ left: x, top: y, transform: 'translate(-' + x + ', -' + y + ')' }}>
      <div className={aqua.float + ' shiba-faceplate'}>
        <div className={aqua.heading} {...drag}>
          <h2 className="flex-1 truncate text-center" title={title}>{title}</h2>
          <Button type="button" variant="ghost" iconOnly size="small" aria-label="Close room chat" onMouseDown={event => event.preventDefault()} onClick={close}>
            <CloseIcon aria-hidden />
          </Button>
        </div>
        <div className={aqua.content}>{children}</div>
      </div>
    </div>
  )
}
export function TheatreLayout({ playing, title, children, stage, controls }: {
  playing: boolean
  title: string
  children: ReactNode
  stage: ReactNode
  controls: ReactNode
}) {
  const [chat, setChat] = useState<'unmounted' | 'open' | 'hidden'>('unmounted')
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!playing) return
    const controls = rail.current!
    const housing = controls.closest<HTMLElement>('.aq-case')
    if (!housing) return
    return observeSize(() => {
      housing.style.setProperty('--aq-rail-height', controls.offsetHeight + 'px')
    }, controls)
  }, [playing])
  useEffect(() => {
    if (!playing) setChat('unmounted')
  }, [playing])
  return (
    <>
      <div className={aqua.viewport}>
        <div className={aqua.body} data-watch="true">
          {stage}
          <div className={aqua.floatArea} inert={chat !== 'open'}>
            {chat !== 'unmounted' && <FloatingChat title={title} close={() => setChat('hidden')}>{children}</FloatingChat>}
          </div>
        </div>
      </div>
      <div ref={rail} className={aqua.rail}>
        {controls}
        <RailButton label="Room chat" pressed={chat === 'open'} onClick={() => setChat(chat === 'open' ? 'hidden' : 'open')}>
          <ChatRoundLineIcon size={18} />
        </RailButton>
      </div>
    </>
  )
}
