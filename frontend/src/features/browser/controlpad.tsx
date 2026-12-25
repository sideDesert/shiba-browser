import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react'
import { bindControls, type Send, type TouchTap } from './use-control-pad'
import { bindZoom } from './view-zoom'

export function ControlPad({ aspectRatio, children, onInput, onTouchTap }: {
  aspectRatio: number | null; children: ReactNode; onInput?: Send; onTouchTap?: TouchTap
}) {
  const ref = useRef<HTMLDivElement>(null)
  const send = aspectRatio ? onInput : undefined
  const touchTap = useEffectEvent((point: Parameters<TouchTap>[0]) => {
    if (onTouchTap) onTouchTap(point)
  })
  useEffect(() => {
    const pad = ref.current
    if (!pad || !aspectRatio) return
    const stopZoom = bindZoom(pad, send, point => touchTap(point))
    const stopControls = send && bindControls(pad, send)
    return () => {
      if (stopZoom) stopZoom()
      if (stopControls) stopControls()
    }
  }, [aspectRatio, send])
  return <div ref={ref} tabIndex={send ? 0 : undefined} role={send ? 'group' : undefined}
    aria-label={send ? 'Shared browser controls. Escape goes to the shared browser. Shift+Escape releases keyboard focus.' : undefined}
    className="relative focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--text) [&>video]:absolute [&>video]:inset-0 [&>video]:size-full [&>video]:object-contain"
    style={aspectRatio
      ? { width: `min(100cqw, ${100 * aspectRatio}cqh)`, aspectRatio, touchAction: 'none' }
      : { width: '100%', height: '100%' }}>
    {children}
  </div>
}
