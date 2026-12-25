import { useHardwarePress } from '../../components/ui/analog-button'
import { useRef, useLayoutEffect } from 'react'
import { Button } from '../../components/ui/button'
import { useHardwareSound } from '../../shared/audio/use-sound'

export function Screw({ rotation = 0, size }: { rotation?: number; size?: 'small' }) {
  const play = useHardwareSound()
  const head = useRef<SVGPathElement>(null)
  const angle = useRef(0)
  const frame = useRef(0)
  const renderAngle = () => {
    if (head.current) head.current.setAttribute('transform', 'rotate(' + (rotation + angle.current) + ' 12 12)')
  }
  useLayoutEffect(renderAngle, [rotation])
  const press = useHardwarePress(() => {
    play('turn')
    const started = performance.now()
    const origin = angle.current
    function turn(now: number) {
      angle.current = (origin + Math.max(0, now - started) * 90 / 500) % 360
      renderAngle()
      frame.current = requestAnimationFrame(turn)
    }
    frame.current = requestAnimationFrame(turn)
  }, () => cancelAnimationFrame(frame.current), true)

  return <Button variant="unstyled" size="hardware" className={`
    screw-handle focus-visible:[&_.desktop-screw]:[outline:1px_solid_var(--screen-reflection)] focus-visible:[&_.desktop-screw]:outline-offset-3 relative inline-flex cursor-grab touch-none select-none [-webkit-touch-callout:none]
    rounded-circle before:absolute before:[inset:-7px] active:cursor-grabbing
  `} aria-label="Hold to turn screw"
    {...press} onContextMenu={event => event.preventDefault()}>
    <span className={`
      desktop-screw inline-flex flex-none size-[13px] rounded-circle align-middle data-[size=small]:[scale:.75]
      [&_svg]:fill-(--screen-bezel)
    `} data-size={size} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path ref={head} transform={'rotate(' + rotation + ' 12 12)'}
          d="M10 4H14L14.5 9.5L20 10V14L14.5 14.5L14 20H10L9.5 14.5L4 14V10L9.5 9.5Z" />
      </svg>
    </span>
  </Button>
}
