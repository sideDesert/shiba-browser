import { observeSize } from '../../lib/observe-size'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { Button } from '../../components/ui/button'
import { useHardwareSound } from '../../shared/audio/use-sound'

type ExtendedGlyphScreenProps = {
  id: string
  label: string
  light?: 'amber' | 'blue'
  compact?: boolean
  open: boolean
  onPullStart?: () => void
  onOpenChange: (open: boolean) => void
  children: ReactNode
}

export function ExtendedGlyphScreen({ id, label, light = 'amber', compact, open, onPullStart, onOpenChange, children }: ExtendedGlyphScreenProps) {
  const screen = useRef<HTMLElement>(null)
  const tray = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const frame = screen.current
    const content = tray.current
    if (!frame || !content) return
    const measure = () => frame.style.setProperty('--tray-height', content.offsetHeight + 'px')
    measure()
    return observeSize(measure, content)
  }, [])

  const play = useHardwareSound()
  const gesture = useRef<'idle' | 'suppress-click' | {
    phase: 'pressed' | 'dragging'; frame: HTMLElement; pointer: number; start: number; origin: number; travel: number
  }>('idle')

  function cancel() {
    const grip = gesture.current
    if (typeof grip === 'string') return
    gesture.current = grip.phase === 'dragging' ? 'suppress-click' : 'idle'
    grip.frame.style.height = ''
    grip.frame.style.transition = ''
  }

  function toggle() {
    play(open ? 'release' : 'latch')
    onOpenChange(!open)
  }

  return <div data-open={open} className="extended-screen-housing relative [.service-toolbar_&]:absolute [.service-toolbar_&]:[inset:100%_0_auto]
    [.service-toolbar_&]:rounded-[inherit] [.service-toolbar_&]:[box-shadow:inherit] [.service-toolbar_&]:[background:inherit]
    [.service-toolbar_&[data-open=true]]:overflow-y-auto
    [.service-toolbar_&[data-open=true]]:max-h-[calc(100dvh_-_100%)]
    [.service-toolbar_&[data-open=true]]:[scrollbar-width:none]">
    <section ref={screen} id={id} aria-label={label} inert={!open} className={`
      extended-glyph-screen relative overflow-clip h-0 data-[open=true]:h-[var(--tray-height,auto)]
      motion-reduce:data-[open]:transition-none after:absolute after:inset-x-0 after:top-0 after:h-(--space-20)
      after:pointer-events-none
    `} data-open={open} data-light={light}>
      <div ref={tray} className="extended-screen-tray absolute inset-x-0 bottom-0 pt-(--space-4) px-(--space-12) pb-(--space-10)">
        <GlyphScreen density="fine" size={compact ? 'compact' : 'standard'}>
          <div className={compact ? undefined : `
            extended-screen-content h-[160px] overflow-auto overscroll-contain [scrollbar-width:none]
            max-[880.01px]:h-[256px] max-[630.01px]:h-[384px] pointer-coarse:min-h-[230px]
            pointer-coarse:max-[630.01px]:h-[454px]
          `}>{children}</div>
        </GlyphScreen>
      </div>
    </section>
    <Button variant="unstyled" size="latch" aria-label="Screen latch"
      aria-controls={id} aria-expanded={open}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        const frame = screen.current
        const content = tray.current
        if (!frame || !content) return
        if (!open && onPullStart) onPullStart()
        event.currentTarget.setPointerCapture(event.pointerId)
        gesture.current = { phase: 'pressed', frame, pointer: event.pointerId,
          start: event.clientY, origin: frame.clientHeight, travel: content.clientHeight }
      }}
      onPointerMove={event => {
        const grip = gesture.current
        if (typeof grip === 'string' || grip.pointer !== event.pointerId) return
        const delta = event.clientY - grip.start
        if (Math.abs(delta) >= 4) grip.phase = 'dragging'
        grip.frame.style.transition = 'none'
        grip.frame.style.height = Math.max(0, Math.min(grip.travel, grip.origin + delta)) + 'px'
      }}
      onPointerUp={event => {
        const grip = gesture.current
        if (typeof grip === 'string' || grip.pointer !== event.pointerId) return
        const distance = (event.clientY - grip.start) * (open ? -1 : 1)
        cancel()
        if (grip.phase === 'dragging' && distance >= Math.min(48, grip.travel / 4)) toggle()
      }}
      onLostPointerCapture={cancel} onPointerCancel={cancel} onBlur={cancel}
      onClick={event => {
        if (gesture.current === 'suppress-click' && event.detail !== 0) gesture.current = 'idle'
        else toggle()
      }} />
  </div>
}
