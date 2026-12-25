import { useEffect, useState, type RefObject } from 'react'

export function useFullscreen(stage: RefObject<HTMLElement | null>, active: boolean, expanded: boolean) {
  const [full, set] = useState(false)
  const pane = () => stage.current && stage.current.closest<HTMLElement>('.aq-unit')
  function fill(target: HTMLElement) {
    if (!target.isConnected) return
    target.popover = 'manual'
    target.showPopover()
    set(true)
  }
  function exit(target: HTMLElement) {
    if (document.fullscreenElement === target) void document.exitFullscreen()
    if (target.matches(':popover-open')) target.hidePopover()
    target.removeAttribute('popover')
    set(false)
  }
  useEffect(() => {
    const target = pane()
    if (!target || !active) return
    if (expanded) fill(target)
    const change = () => set(document.fullscreenElement === target)
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && target.matches(':popover-open') && !target.querySelector('.aq-shade')) exit(target)
    }
    document.addEventListener('fullscreenchange', change)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      document.removeEventListener('keydown', escape)
      exit(target)
    }
  }, [active, expanded])
  function expand() {
    const target = pane()
    if (!target) return
    if (full) exit(target)
    else if (document.fullscreenEnabled) void target.requestFullscreen().catch(() => fill(target))
    else fill(target)
  }
  return { full, expand }
}

export function useCinemaControls(stage: RefObject<HTMLElement | null>, active: boolean, full: boolean) {
  const [visible, show] = useState(false)
  useEffect(() => {
    const pane = stage.current && stage.current.closest('.aq-unit')
    if (!active || !pane) return
    let timer: number
    function wake() {
      show(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => show(false), 2200)
    }
    if (!full) wake()
    pane.addEventListener('pointermove', wake)
    pane.addEventListener('pointerdown', wake)
    pane.addEventListener('keydown', wake)
    pane.addEventListener('focusin', wake)
    return () => {
      window.clearTimeout(timer)
      pane.removeEventListener('pointermove', wake)
      pane.removeEventListener('pointerdown', wake)
      pane.removeEventListener('keydown', wake)
      pane.removeEventListener('focusin', wake)
      show(false)
    }
  }, [active, full])
  return visible
}

export const cinemaLayout = `
  [&_.aq-case]:border-0 [&_.aq-case]:rounded-none
  [&_.aq-theatre]:p-0
  [&_.aq-viewport]:p-0 [&_.aq-viewport]:[clip-path:none] [&_.aq-viewport]:after:hidden
  [&_.aq-viewport>.aq-body]:rounded-none! [&_.aq-browser_video]:object-cover!
  [&_.aq-rail]:inset-x-0 [&_.aq-rail]:top-0
`

export const windowedLayout = `
  [&_.aq-case]:[--rail-bottom:var(--aq-bezel)]!
  [&_.aq-rail]:inset-x-(--aq-bezel) [&_.aq-rail]:bottom-(--aq-bezel)
  [&_.aq-rail]:rounded-b-[clamp(9px,1.8cqw,20px)]
  [&_.aq-float-area]:mb-(--aq-rail-height)
`

export const overlayControls = `
  [&_.aq-theatre]:block [&_.aq-rail]:absolute [&_.aq-rail]:z-4
  [&_.aq-rail]:bg-(--button-overlay-default-background) [&_.aq-rail]:p-(--space-8)
  [&_.aq-rail]:transition-opacity! [&_.aq-rail]:duration-150! [&_.aq-rail]:delay-0! motion-reduce:[&_.aq-rail]:transition-none!
`

export const idleCinema = `
  [&_.aq-rail:not(:has(:focus-visible))]:opacity-0! [&_.aq-rail:not(:has(:focus-visible))]:pointer-events-none
  [&_.aq-viewport>.aq-body]:cursor-none [&_.aq-unit_.camera-actions:not(:focus-within)]:opacity-0 [&_.aq-unit_.camera-actions:not(:focus-within)]:pointer-events-none
`
