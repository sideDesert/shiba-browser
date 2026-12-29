import { useLayoutEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { cameraShare, cameraWidth, speakerRange, thumbnailWidth } from './camera-size'
import { useCameraEdges } from './camera-edges'
import { usePanelDrag } from './panel-drag'
import { DockBase } from '../../features/desktop/dock-base'
import { camera } from './camera-styles'
import { aqua } from './aqua/styles'

export function Speaker({ children, detached = false, share, onResize }: {
  children: ReactNode; detached?: boolean; share?: number; onResize?: (share: number) => void
}) {
  const [position, place] = useState<{ x: number; y: number }>()
  const drag = usePanelDrag(place)
  const [localShare, setLocalShare] = useState<number>()
  const preference = share ?? localShare
  const size = cameraWidth(speakerRange, preference)
  const panel = useRef<HTMLDivElement>(null)
  const unit = () => detached ? Math.max(7, innerWidth * .0085)
    : panel.current!.parentElement!.clientWidth / 100
  const resize = (scale: number) => (onResize ?? setLocalShare)(scale * unit() <= thumbnailWidth ? 0 : cameraShare(speakerRange, scale))
  const { handles, anchor, edge } = useCameraEdges(target => {
    const rect = target.parentElement!.getBoundingClientRect()
    return { rect, width: rect.width, ratio: rect.height / rect.width }
  }, width => resize(width / unit()))
  useLayoutEffect(() => {
    const tile = panel.current
    if (!tile || !edge.current) return
    const next = anchor(tile.parentElement!.getBoundingClientRect(), tile.getBoundingClientRect())
    if (next) place(next)
  }, [size])
  const pinch = useRef(0)
  function zoom(e: TouchEvent) {
    if (e.touches.length !== 2) return
    const a = e.touches[0], b = e.touches[1]
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    if (e.type === 'touchstart') {
      edge.current = null
      pinch.current = e.currentTarget.getBoundingClientRect().width / unit() / Math.max(distance, 1)
    } else if (pinch.current) resize(distance * pinch.current)
  }
  const x = position ? position.x * 100 + '%' : 'var(--inset-x,100%)'
  const y = position ? position.y * 100 + '%' : '100%'
  const events = {
    ...drag,
    onPointerMove(e: React.PointerEvent<HTMLElement>) { if (!pinch.current) drag.onPointerMove(e) },
    onTouchEnd() { pinch.current = 0 },
    onTouchCancel() { pinch.current = 0 },
    onTouchStart: zoom, onTouchMove: zoom,
    onDoubleClick() { resize(size > 25 ? speakerRange.min : 36) },
  }
  const location = { left: x, top: y, transform: 'translate(calc(-1 * ' + x + '), -' + y + ')' }
  if (detached) {
    const width = (scale: number) => 'min(48vw, 55vh, max(' + Math.max(thumbnailWidth, scale * 7) + 'px, ' + scale * .85 + 'vw))'
    return <>
      {position && <div aria-hidden className="shrink-0 aspect-[1.6]" style={{ width: width(23) }} />}
      <aside {...events} aria-label="Participant video"
        className={camera.cameraDock + ' aq-float-slot touch-none [&_ul]:touch-none! ' + (position ? 'absolute z-3' : '')}
        style={{ width: width(size), ...(position && location) }}>
        <DockBase><ul>{children}</ul></DockBase>
      </aside>
    </>
  }
  const minimum = preference === undefined ? speakerRange.initial * 5.5 : thumbnailWidth
  return <div className={aqua.floatArea + ' [container-type:size]'}>
    <div ref={panel} {...events} className="aq-float-slot pointer-events-auto absolute cursor-grab active:cursor-grabbing touch-none
      max-w-[160cqh] handheld:max-w-[calc(100cqh_*_var(--camera-ratio,1.6))]"
      style={{ width: 'min(100%, max(' + minimum + 'px, ' + size + 'cqw))', ...location }}>
      <ul>{children}</ul>
      {handles}
    </div>
  </div>
}
