import { useId, type ReactNode } from 'react'
import { Gradient } from '../../shared/gradient'

const dark = 'var(--screen-bezel)'
const ivory = 'var(--hardware-ivory)'
const light = 'var(--meridian-key-light)'

const steel = 'var(--hardware-steel-face)'
const graphite = 'var(--hardware-graphite-recess)'
const reflection = 'var(--hardware-steel-glint)'
const shadow = 'var(--hardware-brass-recess)'
const gold = 'var(--hardware-brass-light)'

export function SurfaceGrain() {
  const id = useId()
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 size-full pointer-events-none mix-blend-overlay opacity-25 rounded-[inherit]"
    >
      <filter id={id} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".83" numOctaves="3" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#${id})`} />
    </svg>
  )
}

export function Case({ children }: { children?: ReactNode }) {
  const id = useId()
  return (
    <div
      className="relative isolate aspect-[444/800] w-full overflow-hidden rounded-[17cqw] bg-(--hardware-brass-face)
      shadow-[0_1.5cqw_1.5cqw_var(--hardware-shade-136),1cqw_4cqw_7cqw_var(--screen-bezel)]"
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_32%_20%,var(--hardware-brass-light),transparent_62%),linear-gradient(115deg,transparent_54%,var(--hardware-shade-17))]" />
      <SurfaceGrain />
      {children}
      <svg
        aria-hidden="true"
        viewBox="0 0 444 800"
        className="absolute inset-0 size-full pointer-events-none rounded-[inherit]
        shadow-[inset_0_1px_1px_var(--hardware-glint-204),inset_.7cqw_1.3cqw_2cqw_var(--hardware-glint-128),inset_-1.2cqw_-2.6cqw_2.2cqw_var(--hardware-brass-falloff)]"
      >
        <defs>
          <Gradient
            id={id}
            x2=".22"
            y2=".15"
            stops={[
              [0, light, 0.88],
              [0.42, light, 0.42],
              [1, light, 0],
            ]}
          />
          <Gradient
            id={id + 'edge'}
            vertical
            stops={[
              [0, light, 0.66],
              [0.09, light, 0.12],
              [0.69, light, 0.06],
              [1, light, 0],
            ]}
          />
          <Gradient
            id={id + 'lip'}
            vertical
            stops={[
              [0, shadow, 0],
              [0.93, shadow, 0],
              [1, shadow, 0.37],
            ]}
          />
        </defs>
        <rect width="444" height="800" fill={`url(#${id}lip)`} />
        <rect x="6" y="7" width="432" height="784" rx="69" fill="none" stroke={`url(#${id}edge)`} strokeWidth="2" />
        <rect x="9" y="10" width="426" height="780" rx="66" fill="none" stroke={`url(#${id})`} strokeWidth="6" />
      </svg>
    </div>
  )
}

export function PaperFibers({ id }: { id: string }) {
  return (
    <filter id={id} x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".68 .92" numOctaves="3" seed="71" />
      <feColorMatrix type="saturate" values="0" />
      <feComponentTransfer>
        <feFuncA type="linear" slope="2.4" intercept="-.85" />
      </feComponentTransfer>
    </filter>
  )
}

export function TapeLabel() {
  const id = useId()
  const paper = 'M6 2H85Q93 2 98 15V32Q98 36 94 36H6Q2 36 2 32V6Q2 2 6 2Z'
  const curl = 'M85 2C90 2 86 11 92 12Q97 12 98 15C98 10 91 1 85 2Z'
  return (
    <svg viewBox="0 0 100 39" className="w-full overflow-visible" aria-label="MR 071">
      <defs>
        <Gradient
          id={id + 'paper'}
          x2=".45"
          y2="1"
          stops={[
            [0, light],
            [0.48, 'var(--lounge-case-light-stop-4)'],
            [1, ivory],
          ]}
        />
        <Gradient
          id={id + 'fold'}
          x1=".1"
          y1=".9"
          x2=".86"
          y2=".16"
          stops={[
            [0, 'var(--lounge-case-light-stop-1)'],
            [0.35, 'var(--lounge-case-light-stop-6)'],
            [0.61, light],
            [0.85, ivory],
            [1, 'var(--lounge-case-light-stop-3)'],
          ]}
        />
        <clipPath id={id + 'cut'}>
          <path d={paper} />
        </clipPath>
        <PaperFibers id={id + 'fibers'} />
        <filter id={id + 'lift'} x="-35%" y="-35%" width="180%" height="200%">
          <feGaussianBlur stdDeviation="1.2" />
        </filter>
      </defs>
      <path d={paper} transform="translate(.8 1.9)" fill={dark} opacity=".56" filter={`url(#${id}lift)`} />
      <path d={paper} transform="translate(0 .85)" fill="var(--lounge-case-light-stop-1)" />
      <path d={paper} fill={`url(#${id}paper)`} stroke={light} strokeWidth=".6" />
      <g clipPath={`url(#${id}cut)`}>
        <rect width="100" height="39" filter={`url(#${id}fibers)`} className="mix-blend-multiply" opacity=".36" />
        <path d={curl} transform="translate(-.9 1.9)" fill={shadow} opacity=".72" filter={`url(#${id}lift)`} />
      </g>
      <path d={curl} fill={`url(#${id}fold)`} stroke={light} strokeWidth=".45" />
      <g
        transform="translate(1 -6)"
        fill="none"
        stroke="var(--hardware-tape-lettering)"
        strokeWidth="3.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M12 32 21 16 21 28 32 15 27 32M32 32 39 15M35 18Q60 10 37 25L45 33" />
        <path d="M53 30Q55 15 64 17Q64 30 53 30ZM66 17 77 16 67 32M77 25 84 18 80 32" />
        <path d="M20 36Q49 30 73 35" strokeWidth="2" />
      </g>
    </svg>
  )
}

export function Speaker() {
  const id = useId()
  return (
    <svg viewBox="0 0 100 34" aria-hidden="true" className="w-full overflow-visible">
      <defs>
        <Gradient
          id={id}
          vertical
          stops={[
            [0, shadow],
            [0.42, 'var(--hardware-brass-falloff)'],
            [0.82, gold],
            [1, ivory],
          ]}
        />
        <Gradient
          id={id + 'slot'}
          vertical
          stops={[
            [0, 'var(--hardware-ink)'],
            [0.4, dark],
            [1, shadow],
          ]}
        />
        <pattern id={id + 'mesh'} patternUnits="userSpaceOnUse" width="2.4" height="2.4">
          <circle cx=".6" cy=".6" r=".5" fill={dark} />
          <circle cx="1.8" cy="1.8" r=".5" fill={dark} />
        </pattern>
      </defs>
      {[0, 12, 24].map((y) => (
        <g key={y} transform={`translate(0 ${y})`}>
          <rect width="100" height="10" rx="5" fill={`url(#${id})`} />
          <rect x="1" y=".9" width="98" height="7.8" rx="3.9" fill={`url(#${id}slot)`} />
          <rect x="2" y="2" width="96" height="6" rx="3" fill={`url(#${id}mesh)`} />
          <path d="M4 8.7H96" stroke={gold} strokeWidth=".45" />
        </g>
      ))}
    </svg>
  )
}

export function Reels({ playing = true, fast = false }: { playing?: boolean; fast?: boolean }) {
  const id = useId()
  const paint = (name: string) => `url(#${id}-${name})`
  return (
    <svg viewBox="0 0 216 66" className="w-full" aria-hidden="true">
      <defs>
        <Gradient
          id={id + '-lip'}
          vertical
          stops={[
            [0, shadow],
            [0.48, gold],
            [1, light],
          ]}
        />
        <Gradient
          id={id + '-well'}
          vertical
          stops={[
            [0, dark],
            [0.2, 'var(--hardware-ink)'],
            [0.68, graphite],
            [1, steel],
          ]}
        />
        <Gradient
          id={id + '-rim'}
          x2=".36"
          y2="1"
          stops={[
            [0, reflection],
            [0.26, steel],
            [0.6, dark],
            [1, reflection],
          ]}
        />
        <Gradient
          id={id + '-hub'}
          x2=".32"
          y2="1"
          stops={[
            [0, light],
            [0.45, ivory],
            [0.88, 'var(--lounge-case-light-stop-6)'],
            [1, ivory],
          ]}
        />
        <Gradient
          id={id + '-pointer'}
          gradientUnits="userSpaceOnUse"
          y1="21"
          y2="45"
          x2="0"
          stops={[
            [0, ivory],
            [0.15, gold],
            [1, 'var(--hardware-brass-stripe)'],
          ]}
        />
      </defs>
      <rect width="216" height="66" rx="33" fill={paint('lip')} />
      <rect x="1.5" y="1.5" width="213" height="62.5" rx="31" fill={dark} />
      <rect x="5" y="5" width="206" height="56" rx="28" fill={paint('well')} />
      {[52, 164].map((x) => (
        <g key={x} transform={`translate(${x} 33)`}>
          <circle cy="2" r="28" fill={dark} />
          <circle r="26.5" stroke={paint('rim')} strokeWidth="1.4" fill={graphite} />
          <circle cy="1" r="23.5" fill={dark} />
          <circle r="22" fill={paint('hub')} stroke={light} strokeWidth=".7" />
          <circle r="19.8" fill="none" stroke={shadow} strokeOpacity=".45" strokeWidth=".8" />
          <circle r="18.5" fill="none" stroke={light} strokeOpacity=".8" />
          <circle cy=".8" r="14" fill={light} />
          <circle r="14" fill={dark} />
          <g
            className="motion-safe:animate-spin"
            style={{ animationDuration: fast ? '.9s' : '5s', animationPlayState: playing ? 'running' : 'paused' }}
          >
            <circle r="12" pathLength="12" strokeDasharray="1 1" stroke={ivory} strokeWidth="5" />
          </g>
        </g>
      ))}
      <rect x="94" y="19" width="28" height="28" rx="4" stroke={paint('rim')} fill={dark} />
      <rect x="96" y="21" width="24" height="24" rx="3" fill={paint('rim')} />
      <path d="M97 26H119M97 33H119M97 40H119" stroke={dark} strokeWidth="3.6" />
      <path d="M109 23V43" stroke={dark} strokeWidth="6" strokeLinecap="round" />
      <path d="M108 23V43" stroke={paint('pointer')} strokeLinecap="round" strokeWidth="4.5" />
      <circle cx="107.5" cy="23" r="1" fill={light} />
    </svg>
  )
}
