import { useId } from 'react'
import { Gradient } from '../../../shared/gradient'
import { aqua } from './styles'

export function CallIcon() {
  const id = useId()
  const handset = 'M3 6Q2 8 4 13Q9 25 21 29Q24 30 26 28L29 24Q30 22 28 21L22 17Q20 16 18 18L16 20Q10 17 9 13L12 10Q13 9 12 7L9 2Q8 0 6 2Z'
  return <svg viewBox="-5 -5 42 42" aria-hidden data-art="call" className={aqua.icon + ' [background:none]! text-(--signal-blue)'}>
    <defs>
      <Gradient id={id} x1="0" y1="1" x2="0.65" y2="0.35" stops={[
        [0, 'var(--tomoshibi-bezel)'], [.45, 'var(--signal-halo)'], [.8, 'currentColor'], [1, 'var(--hardware-reflection)'],
      ]} />
    </defs>
    <path d={handset} fill="var(--signal-halo)" transform="translate(0 2)" />
    <path d={handset} fill={'url(#' + id + ')'} stroke="currentColor" strokeWidth=".7" />
    <path d="M4 9Q7 20 21 27M19 19L21 18L26 21M6 4L8 3L11 8" stroke="var(--hardware-reflection)" strokeLinecap="round" fill="none" opacity=".85" />
    <g fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" className="[filter:drop-shadow(0_0_1px_currentColor)]">
      {['M18 11Q21 11 21 14','M18 6Q26 6 26 14','M18 1.5Q30.5 1.5 30.5 14'].map((d, index) =>
        <path key={d} d={d} className="motion-safe:animate-[aq-broadcast_1.35s_ease-in-out_infinite] [.aq-lobby[inert]_&]:[animation-play-state:paused]"
          style={{ animationDelay: index * 140 + 'ms' }} />)}
    </g>
  </svg>
}
