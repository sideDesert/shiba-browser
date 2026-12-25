import { Gradient } from '../../shared/gradient'
import { useEffect, useId, useState } from 'react'

export function FanArc() {
  const id = useId()
  const [strike, setStrike] = useState<{ angle: number; seed: number }>()
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let timer: number
    function schedule() {
      clearTimeout(timer)
      setStrike(undefined)
      if (motion.matches || document.hidden) return
      timer = window.setTimeout(
        () => {
          setStrike({ angle: Math.random() * 360, seed: Math.floor(Math.random() * 10000) })
          timer = window.setTimeout(schedule, 250)
        },
        3000 + Math.random() * 3000,
      )
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    motion.addEventListener('change', schedule)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
      motion.removeEventListener('change', schedule)
    }
  }, [])
  if (!strike) return null
  return (
    <g className="fan-arc animate-[fan-discharge_var(--duration-picker)_linear_both]" transform={`rotate(${strike.angle} 60 60)`}>
      <defs>
        <filter id={id} filterUnits="userSpaceOnUse" x="20" y="0" width="80" height="90">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".07 .23"
            result="noise"
            numOctaves="3"
            seed={strike.seed}
          />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="10" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <Gradient id={id + '-spill'} radial stops={[[0, 'var(--signal-blue)', .65], [1, 'var(--signal-blue)', 0]]} />
      </defs>
      <ellipse cx="60" cy="22" rx="29" ry="33" fill={`url(#${id}-spill)`} />
      <g className="fan-filament [filter:drop-shadow(0_0_1px_var(--signal-blue))_drop-shadow(0_0_3px_var(--signal-blue))]">
        <g filter={`url(#${id})`} stroke="var(--shine)" fill="none">
          <path d="M41 5L47 17L54 15L58 24L68 22L73 31L80 30L86 45L92 46" />
          <path d="M58 24L53 31L55 37L46 42M74 31L83 24L88 26L94 20" strokeWidth=".75" />
        </g>
      </g>
    </g>
  )
}
