import { Gradient } from '../../shared/gradient'
import { observeSize } from '../../lib/observe-size'
import { metalFrame } from './service-classes'
import { GlyphText } from '../../components/ui/glyph-text'
import { memo, useId, useLayoutEffect, useRef, useState } from 'react'

const schematicLabels = [[18, 34], [258, 25], [256, 109], [14, 122], [12, 244], [265, 237], [270, 360]]

function strokes(count: number, d: string, x: number, y: number) {
  return Array.from({ length: count }, (_, i) => <path key={i} d={d} transform={`translate(${i * x} ${i * y})`} />)
}

export const schematic = (
  <svg className="schematic size-full min-h-0 text-shadow-none rig-compact:max-h-[23cqh] rig-wide:max-h-[34cqh]"
    viewBox="0 6 320 380" fill="none" stroke="currentColor" strokeLinejoin="round" aria-hidden="true">
    <g className="manual-lines">
      <path strokeDasharray="3 4" opacity=".6" d="M47 66V226M152 99V259M256 66V226M150 102V113M150 190V193" />
      <g transform="translate(0 0)" className="lit">
        <g>
          <path d="M47 54L150 21L256 54L152 87Z M47 54V66L152 99L256 66V54M152 87V99" />
          {strokes(9, 'M153 36l49 15', -5, 1.7)}
          <path d="M57 54L150 25L245 54L152 83Z M57 62l26 8M221 72l25-8" />
          <path d="M64 60V39H18M230 61L251 30H282" />
        </g>
      </g>
      <g transform="translate(0 28)">
        <g>
          <path d="M47 113L150 80L256 113L152 146Z M47 113V119L152 152L256 119V113M152 146V152" />
          {[[89, 108], [121, 118], [153, 128], [119, 96], [151, 106], [183, 116]].map(([x, y]) =>
            <path key={x} transform={`translate(${x} ${y})`} d="M0 0l23 7 17-6-23-7Z M0 0v6l23 7 17-6V1M23 7v6" />
          )}
          <path d="M70 114l80 25 78-25M80 109l69 22 64-21M63 114L43 99H15M208 112L248 86H281" />
        </g>
      </g>
      <g transform="translate(0 60)">
        <g>
          <path d="M47 166L150 133L256 166L152 199Z M47 166V211L152 244L256 211V166M152 199V244 M56 176l84 26v27l-84-26Z M64 186l40 12v5l-40-12Z M118 206l13 4v9l-13-4Z" />
          {strokes(10, 'M182 199l62-20', 0, 2.7)}
          <path d="M56 211v6l14 5v-6M127 234v6l13 4v-6M162 235v6l14-5v-6M92 205L42 189H12M233 197L258 182H288" />
        </g>
      </g>
      <g transform="translate(0 83)">
        <g>
          <path d="M10 247L64 227L180 263L126 284Z M10 247V255L126 292L180 271V263M126 284V292" />
          {[0, 1, 2, 3].map(i =>
            <path key={i} d="M60 233l100 31" strokeDasharray="6 1.5" strokeWidth="3" transform={`translate(${-10 * i} ${4 * i})`} />
          )}
          <path d="M160 273H266" />
        </g>
      </g>
    </g>
    {schematicLabels.map(([x, y], i) =>
      <foreignObject key={i} x={x} y={y - 14} width="34" height="15">
        <GlyphText>{`00${i + 1}`}</GlyphText>
      </foreignObject>
    )}
  </svg>
)

export const Meter = memo(function Meter({ index }: { index: number }) {
  const id = useId()
  const [stain, grain, print, hub] = ['stain', 'grain', 'print', 'hub'].map(name => id + name)
  return (
    <div className={`meter p-[5%_8%] grid min-h-0 rig-wide:p-0 ${metalFrame} rounded-[1cqw]`} aria-hidden="true">
      <svg viewBox="0 0 240 106" preserveAspectRatio="none">
        <defs>
          <filter id={stain} colorInterpolationFilters="sRGB">
            <feGaussianBlur stdDeviation="2.1" result="wash" />
            <feTurbulence type="fractalNoise" baseFrequency=".055" numOctaves="5" seed="17" result="noise" />
            <feDisplacementMap in="wash" in2="noise" scale="27" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id={grain} colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency=".44" numOctaves="5" seed="9" />
            <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3 0 0 0 -2.22" result="spots" />
            <feTurbulence type="fractalNoise" baseFrequency="2.3" numOctaves="2" seed="6" />
            <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .48 0 0 0 -.18" />
            <feMerge>
              <feMergeNode />
              <feMergeNode in="spots" />
            </feMerge>
            <feComposite in="SourceGraphic" operator="in" />
          </filter>
          <filter id={print} colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency=".92" numOctaves="3" seed="9" result="fibres" />
            <feDisplacementMap in="SourceGraphic" in2="fibres" scale=".42" xChannelSelector="R" yChannelSelector="G" result="ink" />
            <feColorMatrix in="fibres" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1.4 0 .38" />
            <feComposite in="ink" operator="in" />
          </filter>
          <Gradient id={hub} x2=".25" y2="1" stops={[[0, 'var(--steel)'], [.32, 'var(--ink)'], [1, 'var(--dark)']]} />
        </defs>
        <g fill="var(--brass)" filter={`url(#${stain})`}>
          <path opacity=".24" d="M-8 -8H245V19Q222 25 189 5T52 9Q22 30 -8 32Z" />
          <path opacity=".21" d="M-6 60Q21 66 25 88T87 110H-6ZM174 110Q224 102 217 80T246 61V110Z" />
          <path fill="none" stroke="var(--brass)" opacity=".45" d="M-4 51Q19 54 27 84T91 108M200 110Q239 98 229 76T245 49" />
          <circle cx="32" cy="83" r="4" opacity=".44" />
          <circle cx="41" cy="79" r="2" opacity=".5" />
          <circle cx="181" cy="10" r="6" opacity=".25" />
        </g>
        <rect width="240" height="106" fill="var(--steel)" opacity=".56" filter={`url(#${grain})`} />
        <g filter={`url(#${print})`} opacity=".95">
          <path d="M23 63A138 138 0 0 1 217 63" stroke="currentColor" fill="none" />
          <path d="M185 38A138 138 0 0 1 217 63" stroke="var(--hardware-red-shadow)" strokeWidth="3" fill="none" />
          {Array.from({ length: 41 }, (_, i) => (
            <g key={i} transform={`rotate(${i * 2.25 - 45} 120 161)`}>
              <path d={`M120 23v-${i % 5 ? 4 : 9}`} stroke={i > 34 ? 'var(--hardware-red-shadow)' : 'currentColor'} />
              {i % 10 === 0 && (
                <text className="scale-number" x="120" y="12" textAnchor="middle" fontSize="12">{8 + i / 5}</text>
              )}
            </g>
          ))}
          <g textAnchor="middle">
            <text lang="ja" x="120" y="61" fontSize="11">バッテリ電圧</text>
            <text x="120" y="81" fontSize="16">V</text>
          </g>
          <text x="15" y="96" fontSize="7">HM • 42</text>
          <text lang="ja" x="190" y="96" fontSize="7">自動車用</text>
        </g>
        <g className="needle [filter:drop-shadow(2px_1.4px_0.8px_color-mix(in_srgb,var(--ink)_48%,transparent))]
          motion-safe:[transition:transform_var(--duration-picker)_var(--ease-control)] origin-[120px_161px]" style={{ transform: `rotate(${[22, 12, 29, 18][index]}deg)` }}>
          <path d="M117 161L119.5 18H120.5L123 161Z" fill="var(--ink)" />
          <path d="M120 18V39" stroke="var(--hardware-red-shadow)" strokeWidth="1.5" />
        </g>
        <circle cx="120" cy="119" r="24" fill={`url(#${hub})`} stroke="var(--steel)" strokeWidth=".8" />
        <path
          d="M7 42l26 -12m-21 12 8 -4M151 91q36 -9 58 -27M197 76l16 -12M43 15l13 4"
          fill="none"
          stroke="var(--shell)"
          strokeWidth=".2"
          opacity=".38"
        />
      </svg>
      <div className="meter-glass absolute [inset:9%] rounded-[0.5cqw] opacity-36 rig-compact:[inset:18%_7%] rig-compact:h-[64%] rig-compact:w-[86%]" />
    </div>
  )
})

export const Cable = memo(function Cable({ slot, active }: { slot: number; active: boolean }) {
  const id = useId()
  const color = ['hibari-red', 'screen-phosphor', 'lamp', 'signal-blue'][slot]
  const bend = 72 + slot * 20
  const cable = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(1000)

  useLayoutEffect(() => {
    const wire = cable.current!
    const socket = wire.parentElement!
    const resize = () => {
      const diameter = socket.clientWidth
      if (diameter) setWidth(Math.max(1000, (wire.clientWidth * 34) / diameter))
    }
    resize()
    return observeSize(resize, wire, socket)
  }, [])

  const end = width * (0.39 - slot * 0.064)
  return (
    <>
      <svg
        ref={cable}
        className="cable absolute top-1/2 right-1/2 w-[100cqw] max-w-none h-[33cqh] overflow-visible pointer-events-none rig-compact:w-[133cqw] rig-compact:h-[16cqh]"
        style={{ color: `var(--${color})` }}
        data-active={active}
        aria-hidden="true"
        viewBox={`0 0 ${width} 180`}
        preserveAspectRatio="none"
      >
        <defs>
          <pattern id={id + '-braid'} width="4" height="4" patternUnits="userSpaceOnUse">
            <path d="M0 0L4 4M0 4L4 0" stroke="var(--dark)" strokeWidth="1.2" opacity=".35" />
            <path d="M.7 3.3L3.3 .7M0 0L1.3 1.3M2.7 2.7L4 4" stroke="var(--dark)" strokeWidth="2.1" opacity=".24" />
            <path d="M.55 3L3 .55M0 .25L1.1 1.35M2.65 2.9L3.75 4" stroke="color-mix(in srgb, currentColor 55%, var(--shell))" strokeWidth=".7" opacity=".25" />
          </pattern>
          <path id={id} d={`M${width} 4 V10 Q${width} ${bend} ${width - 76 - slot * 37} ${bend} H${end + 80} Q${end} ${bend} ${end} 200`} />
        </defs>
        <g fill="none">
          <use href={'#' + id} stroke="var(--dark)" strokeWidth="18" />
          {[[15, 0, .09], [13, -.55, .16], [11, -1.2, .24], [8, -2, .35]].map(([weight, offset, opacity]) =>
            <use key={weight} href={'#' + id} stroke="currentColor" strokeWidth={weight} x={offset} y={offset} opacity={opacity} />)}
          <use href={'#' + id} stroke="var(--shell)" strokeWidth="8" x="-1.6" y="-1.6" opacity=".09" />
          <use href={'#' + id} stroke={`url(#${id}-braid)`} strokeWidth="15" />
          <use href={'#' + id} stroke="var(--shell)" strokeWidth="5.5" x="-2" y="-2" opacity=".085" />
          <use href={'#' + id} stroke="var(--shell)" strokeWidth="3" x="-2.3" y="-2.3" opacity=".075" />
          <use href={'#' + id} stroke="var(--dark)" strokeWidth="4" x="5" y="5" opacity=".28" />
        </g>
      </svg>
      <CableSocket active={active} />
    </>
  )
})

function CableSocket({ active }: { active: boolean }) {
  const id = useId()
  return (
    <svg className="cable-socket absolute inset-0 size-full overflow-visible pointer-events-none" viewBox="-17 -17 34 34" aria-hidden="true">
      <defs>
        <Gradient id={id + '-shadow'} vertical stops={[[0, 'var(--dark)', .85], [1, 'var(--dark)', 0]]} />
        <Gradient id={id + '-socket'} radial stops={[
          [.4, 'var(--shell)'], [.51, 'var(--hardware-brass-glint)'], [.59, 'var(--hardware-brass-highlight)'],
          [.67, 'var(--hardware-brass-face)'], [.77, 'var(--hardware-brass-stripe)', .48],
          [1, 'var(--hardware-brass-stripe)', 0],
        ]} />
        <filter id={id + '-reflection'} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.35" />
        </filter>
        <Gradient id={id + '-edge'} gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="11" stops={[
          [0, 'var(--hardware-brass-glint)'], [.36, 'var(--hardware-brass-face)'],
          [.72, 'var(--hardware-brass-recess)', .5], [1, 'var(--dark)', 0],
        ]} />
        <Gradient id={id + '-boot'} stops={[
          [0, 'var(--steel)'], [.06, 'var(--ink)'], [.2, 'var(--steel)'], [.36, 'var(--rim)'],
          [.47, 'var(--edge)'], [.68, 'var(--steel)'], [.9, 'var(--dark)'], [1, 'var(--steel)'],
        ]} />
        <path id={id + '-groove'} d="M-8 0C-7 3 7 3 8 0" />
        <path id={id + '-sleeve'} d="M-8.5 15.5V0a8.5 8.5 0 0 1 17 0v15.5a8.5 2.6 0 0 1-17 0Z" />
      </defs>
      {active && <circle cx="0" cy="0" r="15" fill={`url(#${id}-socket)`} />}
      <rect x="-8" y="17" width="16" height="6" fill={`url(#${id}-shadow)`} />
      <use href={'#' + id + '-sleeve'} fill={`url(#${id}-boot)`}
        stroke={active ? `url(#${id}-edge)` : 'var(--dark)'} strokeWidth=".65" />
      {[4, 8, 12].map((y) => (
        <g key={y} fill="none" transform={`translate(0 ${y})`}>
          <use href={'#' + id + '-groove'} stroke="var(--dark)" strokeWidth="1.35" opacity=".48" />
          <use href={'#' + id + '-groove'} stroke="var(--dark)" strokeWidth=".7" />
          <use href={'#' + id + '-groove'} y=".75" stroke={`url(#${id}-boot)`} strokeWidth=".55" />
        </g>
      ))}
      {active && <use href={'#' + id + '-sleeve'} fill="none" stroke={`url(#${id}-edge)`}
        strokeWidth="3" filter={`url(#${id}-reflection)`} opacity=".8" />}
    </svg>
  )
}
