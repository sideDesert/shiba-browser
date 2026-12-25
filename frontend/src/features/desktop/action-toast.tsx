import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../components/ui/button'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { GlyphText } from '../../components/ui/glyph-text'
import { matrixPath } from '../../components/ui/matrix-path'
import { toast, useToastQueue, type ToastItem } from '../../components/ui/toast'

function subscribeFullscreen(notify: () => void) {
  document.addEventListener('fullscreenchange', notify)
  return () => document.removeEventListener('fullscreenchange', notify)
}

export function useActionToast() {
  const fullscreen = useSyncExternalStore(subscribeFullscreen, () => document.fullscreenElement, () => null)
  const items = useToastQueue()
  const current = items[0]
  return { current, waiting: items.length - 1, fullscreen, dismiss: () => toast.dismiss(current.key) }
}

const symbols = {
  info: [127, 67, 69, 73, 81, 73, 69, 67, 127],
  success: [0, 8, 16, 32, 16, 8, 4, 2, 0],
  error: [0, 0, 0, 0, 95, 0, 0, 0, 0],
}

export function ActionToast({ item, waiting, onDismiss, fullscreen }: {
  item: ToastItem
  waiting: number
  onDismiss: () => void
  fullscreen: Element | null
}) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [seconds, setSeconds] = useState(Math.ceil(item.duration / 1000))
  const remaining = useRef(item.duration)
  const dismiss = useEffectEvent(onDismiss)
  const paused = hovered || focused

  useEffect(() => {
    if (paused) return
    const deadline = performance.now() + remaining.current
    let timer: number
    function tick() {
      const left = deadline - performance.now()
      if (left <= 0) return dismiss()
      const seconds = Math.ceil(left / 1000)
      setSeconds(seconds)
      timer = window.setTimeout(tick, Math.max(1, left - (seconds - 1) * 1000))
    }
    tick()
    return () => {
      window.clearTimeout(timer)
      remaining.current = Math.max(0, deadline - performance.now())
    }
  }, [paused])

  const body = <div className="action-toast grid grid-cols-[minmax(0,1fr)_auto] items-center gap-(--space-16) max-[680px]:grid-cols-1 max-[680px]:gap-0"
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true) }}
    onPointerLeave={() => setHovered(false)}
    onFocus={event => setFocused(event.target.matches(':focus-visible'))} onBlur={() => setFocused(false)}>
    <div role={item.type === 'error' ? 'alert' : 'status'} className="flex flex-wrap items-center gap-x-(--space-16) gap-y-(--space-8) py-(--space-8)">
      <span className="sr-only">{item.title} {item.description}</span>
      <span className="flex flex-wrap items-center gap-(--space-8) min-w-0 wrap-anywhere" aria-hidden="true">
        <svg width="18" height="14" viewBox="0 0 9 7">
          <path d={matrixPath(item.symbol ?? symbols[item.type])} stroke="currentColor" strokeWidth=".9" strokeLinecap="round" />
        </svg>
        {item.title.split(' ').map((word, i) => <GlyphText key={i} emphasis="peak">{word}</GlyphText>)}
      </span>
      {item.description && <span className="flex flex-wrap items-center gap-(--space-8) min-w-0 wrap-anywhere" aria-hidden="true">
        {item.description.split(' ').map((word, i) => <GlyphText key={i}>{word}</GlyphText>)}
      </span>}
    </div>
    <div className="flex items-center flex-wrap justify-end gap-(--space-8)">
      {waiting > 0 && <GlyphText>{'+' + waiting + ' MORE'}</GlyphText>}
      <span className="flex" aria-hidden="true"><GlyphText>{seconds + 's'}</GlyphText></span>
      {item.action && <Button variant="unstyled" size="display" onClick={() => {
        onDismiss()
        if (item.action) item.action.onAction()
      }}><GlyphText>{item.action.label}</GlyphText></Button>}
      <Button variant="unstyled" size="display" onClick={onDismiss}><GlyphText>DISMISS</GlyphText></Button>
    </div>
  </div>
  return fullscreen ? createPortal(<div className="fixed inset-x-0 top-0 z-50">
    <GlyphScreen density="fine" size="compact">{body}</GlyphScreen>
  </div>, fullscreen) : body
}
