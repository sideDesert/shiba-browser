import { Lobby } from './lobby'
import { ChatActivity } from '../../../features/rooms/chat/room-chat'
import { observeSize } from '../../../lib/observe-size'
import { useLoungeSound } from '../use-lounge-sound'
import { usePanelDrag } from '../panel-drag'
import { aqua } from './styles'
import { Key } from '../../../components/ui/aqua-key'
import { ChatRoundLineIcon, CloseIcon, MenuDotsIcon } from '@solar-icons/react/linear'
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { RailButton } from './parts'

export function Frame({ watching = false, children, screen, overlay }: {
  watching?: boolean
  children: ReactNode
  overlay?: ReactNode
  screen?: ReactNode
}) {
  const sound = useLoungeSound()
  const [showing, setShowing] = useState(watching)
  useEffect(() => {
    if (showing === watching) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setShowing(watching)
    const frame = requestAnimationFrame(() => setShowing(watching))
    return () => cancelAnimationFrame(frame)
  }, [watching, showing])
  return (
    <div className={aqua.unit} onClickCapture={sound}>
      <div className={aqua.case} data-screening={showing}>
        {(screen || !watching) && <Lobby className={aqua.lobby} watching={watching} inert={showing}>{children}</Lobby>}
        {(screen || watching) && (
          <div className={aqua.theatre} inert={!showing}>
            {screen ?? children}
          </div>
        )}
        {overlay}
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
          <Key size="icon" aria-label="Close room chat" onMouseDown={event => event.preventDefault()} onClick={close}>
            <CloseIcon size={16} aria-hidden />
          </Key>
        </div>
        <div className={aqua.content}>{children}</div>
      </div>
    </div>
  )
}
export function TheatreLayout({ playing, fullscreen = false, title, children, stage, controls }: {
  playing: boolean
  fullscreen?: boolean
  title: string
  children: ReactNode
  stage: ReactNode
  controls: ReactNode
}) {
  const activity = useContext(ChatActivity)
  const [chat, setChat] = useState(false)
  const [options, setOptions] = useState(false)
  const rail = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!playing || fullscreen) return
    const controls = rail.current!
    const housing = controls.closest<HTMLElement>('.sv-workspace') ?? controls.closest<HTMLElement>('.aq-case')
    if (!housing) return
    let frame = 0
    const stop = observeSize(([entry]) => {
      const [box] = entry.borderBoxSize || []
      const height = box ? Math.round(box.blockSize) : controls.offsetHeight
      cancelAnimationFrame(frame)
      if (height) frame = requestAnimationFrame(() => housing.style.setProperty('--aq-rail-height', height + 'px'))
    }, controls)
    return () => {
      cancelAnimationFrame(frame)
      stop()
      housing.style.removeProperty('--aq-rail-height')
    }
  }, [playing, fullscreen])
  useEffect(() => {
    if (!playing) setChat(false)
    if (!fullscreen) setOptions(false)
  }, [playing, fullscreen])
  return (
    <>
      <div className={aqua.viewport}>
        <div className={aqua.body} data-watch="true">
          {stage}
          <div className={aqua.floatArea} inert={!chat}>
            {playing && <FloatingChat title={title} close={() => setChat(false)}>
              <ChatActivity.Provider value={chat || activity !== 'live' ? activity : 'background'}>{children}</ChatActivity.Provider>
            </FloatingChat>}
          </div>
        </div>
      </div>
      <div ref={rail} className={fullscreen ? aqua.fullscreenRail : aqua.rail}
        data-collapsed={(fullscreen && !options) || undefined}>
        {fullscreen && <RailButton label="Video options" aria-expanded={options} pressed={options} onClick={() => setOptions(!options)}>
          {options ? <CloseIcon size={18} /> : <MenuDotsIcon size={18} />}
        </RailButton>}
        {controls}
        <RailButton label="Room chat" pressed={chat} onClick={() => setChat(!chat)}>
          <ChatRoundLineIcon size={18} />
        </RailButton>
      </div>
    </>
  )
}
