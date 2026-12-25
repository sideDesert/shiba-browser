import { useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { usePanelDrag } from '../../src/application/lounge/panel-drag'
import { DockBase } from '../../src/features/desktop/dock-base'
import { camera } from '../../src/application/lounge/camera-styles'
import { aqua } from '../../src/application/lounge/aqua/styles'

export function Speaker({ children, detached = false }: { children: ReactNode; detached?: boolean }) {
  const [position, place] = useState<{ x: number; y: number }>()
  const drag = usePanelDrag(place)
  const [size, resize] = useState(23)
  const pinch = useRef(0)
  function zoom(e: TouchEvent) {
    if (e.touches.length !== 2) return
    const a = e.touches[0], b = e.touches[1]
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    if (e.type === 'touchstart') pinch.current = size / Math.max(distance, 1)
    else resize(Math.min(48, Math.max(15, distance * pinch.current)))
  }
  const x = position ? position.x * 100 + '%' : 'var(--inset-x,100%)'
  const y = position ? position.y * 100 + '%' : '100%'
  const events = {
    ...drag,
    onPointerMove(e: React.PointerEvent<HTMLElement>) { if (!pinch.current) drag.onPointerMove(e) },
    onTouchEnd() { pinch.current = 0 },
    onTouchCancel() { pinch.current = 0 },
    onTouchStart: zoom, onTouchMove: zoom,
    onDoubleClick() { resize(size > 25 ? 20 : 36) },
  }
  const location = { left: x, top: y, transform: 'translate(calc(-1 * ' + x + '), -' + y + ')' }
  if (detached) {
    const width = (scale: number) => 'min(48vw, 55vh, max(' + scale * 7 + 'px, ' + scale * .85 + 'vw))'
    return <>
      {position && <div aria-hidden className="shrink-0 aspect-[1.6]" style={{ width: width(23) }} />}
      <aside {...events} aria-label="Participant video"
        className={camera.cameraDock + ' aq-float-slot touch-none [&_ul]:touch-none! ' + (position ? 'absolute z-3' : '')}
        style={{ width: width(size), ...(position && location) }}>
        <DockBase><ul>{children}</ul></DockBase>
      </aside>
    </>
  }
  return <div className={aqua.floatArea}>
    <ul {...events} className="aq-float-slot pointer-events-auto absolute cursor-grab active:cursor-grabbing touch-none"
      style={{ width: 'min(100%, 65cqh, max(' + size * 5.5 + 'px, ' + size + 'cqw))', ...location }}>
      {children}
    </ul>
  </div>
}
