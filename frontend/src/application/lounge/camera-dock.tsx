import { createPortal } from 'react-dom'
import { useLoungeSound } from './use-lounge-sound'
import { CameraEdges } from './camera-edges'
import { panelMinimum } from './camera-size'
import { useCameraSize } from './use-camera-size'
import { Speaker } from './speaker'
import { observeSize } from '../../lib/observe-size'
import { cameraBounds, dragSurface, usePanelDrag } from './panel-drag'
import { camera } from './camera-styles'
import { type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { AltArrowDownIcon, AltArrowUpIcon, EndCallIcon, PinIcon, PinOffIcon, VideocameraIcon, VideocameraOffIcon } from '@solar-icons/react/linear'
import { DockBase } from '../../features/desktop/dock-base'
import { OsTooltip, OsTooltipRail } from '../../components/ui/os-tooltip'
import { Button } from '../../components/ui/button'

type Participant = {
  id: string
  name: string
  media: ReactNode
  local?: boolean
}

export function CallButton({ label, children, tile, disabled, pressed, onClick, ...disclosure }: {
  label: string; children: ReactNode; tile?: boolean; disabled?: boolean; pressed?: boolean; onClick: () => void
  'aria-expanded'?: boolean
  'aria-controls'?: string
  tone?: 'danger'
  'data-sharing'?: boolean
  'data-mic'?: boolean
  'data-camera'?: boolean
}) {
  const nativeTitle = tile || disclosure['aria-controls']
  const button = <Button type="button" size={tile ? 'video-tile' : 'video'} title={nativeTitle ? label : undefined}
    aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick} {...disclosure}>{children}</Button>
  return nativeTitle ? button : <OsTooltip label={label}>{button}</OsTooltip>
}

type CameraSlot = RefObject<HTMLDivElement | null>

function CameraFeed({ destination, children }: { destination?: CameraSlot; children: ReactNode }) {
  const home = useRef<HTMLDivElement>(null)
  const [surface] = useState(() => {
    if (typeof document === 'undefined') return null
    const node = document.createElement('div')
    node.style.display = 'contents'
    return node
  })
  useLayoutEffect(() => {
    const slot = (destination && destination.current) || home.current
    if (surface && slot && surface.parentNode !== slot) slot.appendChild(surface)
  })
  useLayoutEffect(() => () => { if (surface) surface.remove() }, [surface])
  useEffect(() => {
    const video = surface && surface.querySelector('video')
    const tile = surface && surface.closest<HTMLElement>(destination ? '.aq-float-slot' : '.camera-tile')
    if (!video || !tile) return
    const measure = () => {
      const { videoWidth, videoHeight } = video
      if (videoWidth && videoHeight) tile.style.setProperty('--camera-ratio', String(videoWidth / videoHeight))
      else tile.style.removeProperty('--camera-ratio')
    }
    measure()
    video.addEventListener('loadedmetadata', measure)
    video.addEventListener('resize', measure)
    video.addEventListener('emptied', measure)
    return () => {
      video.removeEventListener('loadedmetadata', measure)
      video.removeEventListener('resize', measure)
      video.removeEventListener('emptied', measure)
    }
  }, [surface, destination, children])
  return <div ref={home} style={{ display: 'contents' }}>{surface ? createPortal(children, surface) : children}</div>
}

export function Camera({ person, pinned, pin, visible, toggle, status, pending, covered, destination }: {
  destination?: CameraSlot
  status?: string; pending: boolean; covered: boolean
  person: Participant; pinned: boolean; pin: () => void; visible: boolean; toggle: () => void
}) {
  const { name, local, media } = person
  const Pin = pinned ? PinOffIcon : PinIcon
  const Toggle = visible ? VideocameraOffIcon : VideocameraIcon
  const label = (visible ? 'Hide ' : 'Show ') + name + ' video'
  return <li className={camera.cameraTile} aria-label={name} data-pinned={pinned || undefined}>
    {visible && (!covered || destination) && media
      ? <CameraFeed destination={destination}>{media}</CameraFeed>
      : <VideocameraOffIcon size={24} />}
    <span title={name}>{pinned && <PinIcon size={14} aria-hidden />}<span className="truncate" role={status ? 'status' : undefined}>{status || name}</span></span>
    <div className={camera.cameraActions} hidden={pending}>
      <CallButton tile pressed={pinned} label={(pinned ? 'Unpin ' : 'Pin ') + name} onClick={pin}>
        <Pin size={14} />
      </CallButton>
      {!local && <CallButton tile label={label} onClick={toggle}>
        <Toggle size={14} />
      </CallButton>}
    </div>
  </li>
}

export function useCameraView(active = true) {
  const [pinned, setPinned] = useState<string>()
  const [hidden, setHidden] = useState<string[]>([])
  if (!active && pinned) setPinned(undefined)
  if (!active && hidden.length) setHidden([])
  return {
    pinned, hidden,
    pin: (id: string) => setPinned(pinned === id ? undefined : id),
    toggle: (id: string) => setHidden(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]),
  }
}

export function CameraDock({ open = true, leave, participants, controls, status, fullscreenStage, view }: {
  view: ReturnType<typeof useCameraView>
  fullscreenStage?: HTMLElement | null
  open?: boolean
  leave: () => void
  participants: Participant[]
  controls?: ReactNode
  status?: string
}) {
  const sound = useLoungeSound()
  const dock = useRef<HTMLElement>(null)
  const visibility = useRef<HTMLDivElement>(null)
  const position = useRef<{ x: number; y: number } | null>(null)
  function placePanel(panel: HTMLElement) {
    if (!position.current) return
    const surface = dragSurface(panel)
    const area = surface.getBoundingClientRect()
    const rect = cameraBounds(panel)
    const x = position.current.x * Math.max(0, area.width - rect.width)
    const latchClearance = panel.dataset.handheld && panel.dataset.small ? 18 + 22 - rect.height / 2 : 0
    const y = Math.max(latchClearance, position.current.y * Math.max(0, area.height - rect.height))
    const origin = panel.offsetParent ? panel.offsetParent.getBoundingClientRect() : area
    panel.style.translate = `${area.left - origin.left + x - panel.offsetLeft}px ${area.top - origin.top + y - panel.offsetTop}px`
  }
  const drag = usePanelDrag((next, panel) => {
    if (visibility.current && visibility.current.offsetWidth) return
    position.current = next
    panel.dataset.floating = 'true'
    placePanel(panel)
  }, true)

  const [presence, setPresence] = useState<'visible' | 'exiting' | 'hidden'>(open ? 'visible' : 'hidden')
  const [expanded, setExpanded] = useState(false)
  function toggleControls() {
    if (!expanded && dock.current) {
      const entry = dock.current.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'aq-camera-in')
      if (entry) entry.finish()
    }
    setExpanded(!expanded)
  }
  const [compact, setCompact] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const rosterId = useId()
  const present = open || presence !== 'hidden'
  useLayoutEffect(() => {
    const el = dock.current
    if (!el) return
    if (open) {
      setExpanded(false)
      return setPresence('visible')
    }
    const exit = el.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'aq-camera-out')
    if (!exit) return setPresence('hidden')
    setPresence('exiting')
    let active = true
    const finish = () => { if (active) setPresence('hidden') }
    exit.finished.then(finish, finish)
    return () => { active = false }
  }, [open])
  useLayoutEffect(() => {
    const panel = dock.current
    if (!panel) {
      position.current = null
      return
    }
    const toggle = visibility.current!
    const workspace = panel.parentElement!
    return observeSize(() => {
      setCompact(Boolean(toggle.offsetWidth))
      if (toggle.offsetWidth) {
        panel.style.removeProperty('translate')
        return
      }
      const area = dragSurface(panel).getBoundingClientRect()
      panel.style.setProperty('--surface-width', area.width + 'px')
      panel.style.setProperty('--surface-height', area.height + 'px')
      setRevealed(false)
      panel.style.setProperty('--camera-limit', Math.max(108, workspace.clientHeight - 80) + 'px')
      placePanel(panel)
    }, panel, workspace, dragSurface(panel), toggle)
  }, [present])
  const { pinned, hidden } = view
  const visible = (person: Participant) => person.local || !hidden.includes(person.id)
  const videos = fullscreenStage ? participants.filter(person => person.media && visible(person)) : []
  const speaker = videos.find(person => person.id === pinned) ?? videos.find(person => !person.local) ?? videos[0]
  const fullscreenCamera = useRef<HTMLDivElement>(null)
  const controlsId = useId()
  const list = useRef<HTMLUListElement>(null)
  const size = useCameraSize(list, present, expanded, pinned)
  useLayoutEffect(() => {
    if (size.small || size.needsRoom) setExpanded(false)
  }, [size.small, size.needsRoom, size.box, size.share])
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTo(0, 0)
  }, [pinned])
  useLayoutEffect(() => {
    if (dock.current && !compact) placePanel(dock.current)
  }, [size.box, compact, expanded])
  const lastTiles = useRef<Participant[]>([])
  useLayoutEffect(() => {
    if (!present) lastTiles.current = []
    else if (participants.length) {
      lastTiles.current = participants.map(({ id, name, local }) => ({ id, name, local, media: null }))
    }
  }, [present, participants])
  if (!present) return null
  const placeholders = lastTiles.current.length ? lastTiles.current : [{ id: 'local', name: 'You', local: true, media: null }]
  const tiles = participants.length ? participants : placeholders
  return <>
    {fullscreenStage && speaker && createPortal(
      <Speaker share={size.share} onResize={size.resize}>
        <li className={camera.cameraTile + ' w-full!'}>
          <div ref={fullscreenCamera} style={{ display: 'contents', pointerEvents: 'none' }} />
          <span>{speaker.name}</span>
        </li>
      </Speaker>, fullscreenStage)}
    <aside ref={dock} inert={!open} className={camera.cameraDock + (expanded ? '' : ' ' + camera.cameraCompact)}
      aria-label="Participants" onClickCapture={sound} style={size.style} {...drag}
      data-small={size.small || undefined} data-controls-expanded={expanded} data-sized={size.box && !compact ? true : undefined}
      data-handheld={size.handheld || undefined} data-revealed={revealed || undefined}
      onPointerMove={event => { if (!size.pinching.current) drag.onPointerMove(event) }}>
      <DockBase>
        <div className={camera.cameraRoster}>
          <ul id={rosterId} ref={list} className="data-scroll-pin:[&>li[data-pinned]]:relative!" tabIndex={0} aria-label="Participant videos">
            {tiles.map(person => <Camera key={person.id} person={person}
              pending={!participants.length} status={person.local ? status : undefined}
              visible={visible(person)} covered={!!fullscreenStage}
              destination={speaker === person ? fullscreenCamera : undefined}
              toggle={() => view.toggle(person.id)}
              pinned={pinned === person.id} pin={() => view.pin(person.id)} />)}
          </ul>
          <div ref={visibility} className="camera-visibility hidden shrink-0 self-center" onMouseDown={event => event.preventDefault()}>
            <CallButton aria-expanded={revealed} aria-controls={rosterId}
              label={revealed ? 'Hide participant videos' : 'Show participant videos'} onClick={() => setRevealed(!revealed)}>
              {revealed ? <VideocameraOffIcon size={20} /> : <VideocameraIcon size={20} />}
            </CallButton>
          </div>
          <div className={camera.cameraToggle}>
            <CallButton aria-expanded={expanded} aria-controls={controlsId}
              label={expanded ? 'Hide call controls' : 'Show call controls'} onClick={toggleControls}>
              {expanded ? <AltArrowUpIcon size={16} /> : <AltArrowDownIcon size={16} />}
            </CallButton>
          </div>
        </div>
        <OsTooltipRail placement="window">
          <div id={controlsId} className={camera.cameraControls + (expanded ? '' : ' handheld:any-pointer-coarse:hidden')}>
            {controls}
            <CallButton label="Leave call" tone="danger" onClick={leave}>
              <EndCallIcon size={16} aria-hidden />
            </CallButton>
          </div>
        </OsTooltipRail>
        <CameraEdges minimum={panelMinimum} pinching={size.pinching} resize={(box, next, panel) => {
          position.current = next
          panel.dataset.floating = 'true'
          size.setBox(box)
        }} />
      </DockBase>
    </aside>
  </>
}
