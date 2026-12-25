import { useEffectEvent, useLayoutEffect, useRef } from 'react'
import { playCue } from './dial'

// Separate pen lifts let the dots and cross-strokes follow the writing order.
const lettering = [
  'M84 16 C76 10 48 20 57 24 C65 28 95 27 86 36 C81 41 58 47 50 41',
  'M94 9 Q98 20 95 41 C100 29 111 11 110 27 Q108 45 114 40',
  'M121 22 L119 40',
  'M122 14 l4 -5',
  'M132 8 Q136 25 132 41 C138 17 153 13 149 29 Q146 42 133 40',
  'M171 23 C163 12 149 46 160 41 Q166 39 173 22 Q169 41 175 39',
  'M201 14 L198 42',
  'M196 16 C217 7 248 18 204 25 Q217 29 230 41',
  'M252 25 C245 13 228 46 240 42 Q246 40 254 23 Q249 43 256 42',
  'M278 24 C267 12 253 49 267 42 Q277 37 281 10 Q274 44 282 42',
  'M292 24 Q287 47 295 41',
  'M293 15 l4 -5',
  'M319 24 C308 11 290 54 318 40 Q331 30 318 23',
]
const accents = ['M20 7 34 20', 'M2 27 24 31', 'M12 46 26 41', 'M351 21 364 9', 'M356 31 379 28', 'M354 41 368 47']

export function DirectoryTitle({ active, volume }: { active: boolean; volume: number }) {
  const title = useRef<SVGSVGElement>(null)
  const scribble = useEffectEvent(() => playCue('scribble', volume * 0.65))

  useLayoutEffect(() => {
    if (!active || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Start as the paper clears the top of the bezel.
    let delay = 150
    const strokes = title.current!.querySelectorAll('path')
    const timers: number[] = []
    let pen: HTMLAudioElement | undefined
    const animations = Array.from(strokes, (stroke, index) => {
      // The 175 ms sample covers several letters. Follow the S, b and second a.
      if (index === 0 || index === 4 || index === 8) {
        timers.push(
          window.setTimeout(() => {
            pen = scribble()
          }, delay),
        )
      }
      const duration = Math.max(25, stroke.getTotalLength() * 0.65)
      const animation = stroke.animate({ strokeDashoffset: [1.1, 0] }, { delay, duration, fill: 'backwards' })
      delay += duration
      return animation
    })
    return () => {
      timers.forEach((timer) => clearTimeout(timer))
      pen?.pause()
      animations.forEach((animation) => animation.cancel())
    }
  }, [active])

  return (
    <svg
      ref={title}
      role="img"
      aria-label="Shiba Radio"
      className="relative w-[43cqw] -rotate-2 overflow-visible"
      viewBox="0 0 380 54"
      fill="none"
      stroke="currentColor"
      strokeWidth="4.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray="1 1.1"
    >
      {lettering.map((d) => (
        <path key={d} d={d} pathLength="1" />
      ))}
      <path d="M54 60 Q164 52 335 60" strokeWidth="3" opacity=".85" pathLength="1" />
      <g stroke="var(--hardware-brass-stripe)" strokeWidth="4">
        {accents.map((d) => (
          <path key={d} d={d} pathLength="1" />
        ))}
      </g>
    </svg>
  )
}
