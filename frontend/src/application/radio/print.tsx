import { pacific, desert, velvet } from './motifs'
import { allStations, distance } from './stations'

const gold = 'var(--hardware-brass-glint)'
const cream = 'var(--meridian-key-light)'
const red = 'var(--hardware-red-shadow)'
const plum = 'var(--hardware-tape-lettering)'
const ink = 'var(--screen-bezel)'

export function Flash() {
  return <path fill="currentColor" d="M0-47Q4-3 32 0Q3 3 0 47Q-3 3-32 0Q-4-3 0-47" />
}
export function Tag() {
  return (
    <path
      fill="currentColor"
      d="M-60 26Q-13-64 1-41Q7-34-25 4Q56-60 57-27Q58-14-13 49Q62-44 31-25L-48 34Q-64 40-27-11Z"
    />
  )
}
export function Dots() {
  return (
    <>
      {Array.from({ length: 24 }, (_, i) => (
        <circle
          key={i}
          fill="currentColor"
          stroke="none"
          cx={(i % 6) * 14 - 35}
          cy={Math.floor(i / 6) * 14 - 21}
          r={1.2 + (i % 6) * 0.7}
        />
      ))}
    </>
  )
}
const shapes = {
  ...pacific,
  ...desert,
  ...velvet,
  star: <Flash />,
  tag: <Tag />,
  dots: <Dots />,
}
type Motif = [keyof typeof shapes, number, number, number, number, string, boolean?]
const prints: Motif[][] = [
  [
    ['swell', 126, 34, 1, 0, cream],
    ['wing', 279, 29, 1, -4, cream],
    ['wing', 356, 38, 0.78, 0, cream],
    ['curl', 23, 151, 0.54, 38, cream],
    ['blossom', 20, 215, 0.49, 12, red],
    ['curl', 24, 313, 0.7, -28, cream],
    ['curl', 22, 333, 0.56, -25, cream],
    ['curl', 426, 158, 0.62, -8, cream],
    ['curl', 426, 231, 0.6, -10, cream],
    ['blossom', 425, 346, 0.48, 0, red],
    ['crest', 37, 440, 0.61, -12, cream],
    ['crest', 59, 478, 1, 0, cream],
    ['wing', 385, 447, 0.87, -6, cream],
    ['ripple', 390, 482, 0.93, -6, cream],
    ['crest', 57, 613, 0.99, -8, cream],
    ['spray', 37, 643, 1, 0, cream],
    ['blossom', 66, 698, 0.99, -5, red],
    ['ripple', 79, 776, 0.38, -15, cream],
    ['ripple', 172, 781, 0.46, 14, cream],
    ['blossom', 122, 763, 0.54, 14, red],
    ['wing', 366, 593, 1, -4, cream],
    ['breaker', 402, 642, 0.7, 16, cream],
    ['breaker', 386, 697, 1.08, 36, cream],
    ['spray', 400, 730, 1, -19, cream, true],
    ['breaker', 357, 760, 0.91, 14, cream],
    ['ripple', 305, 784, 1.05, 2, cream],
  ],
  [
    ['tag', 90, 36, 1, 12, plum],
    ['tag', 234, 28, 1.3, 17, plum],
    ['dots', 357, 33, 0.6, -23, plum],
    ['dots', 13, 151, 0.54, -66, plum],
    ['star', 21, 230, 0.53, 0, cream],
    ['tag', 17, 352, 0.9, -46, plum],
    ['tag', 433, 152, 0.76, -35, plum],
    ['dots', 429, 314, 0.52, -64, plum],
    ['dots', 25, 445, 0.55, 40, plum],
    ['star', 342, 461, 0.47, 0, cream],
    ['tag', 399, 473, 0.94, 0, plum],
    ['star', 40, 598, 0.66, 0, cream],
    ['tag', 55, 674, 1.32, -14, plum],
    ['dots', 88, 750, 0.82, -25, plum],
    ['dots', 373, 598, 0.85, -22, plum],
    ['tag', 384, 677, 1.16, -12, plum],
    ['star', 310, 762, 0.52, 0, cream],
    ['tag', 202, 791, 0.85, 16, plum],
  ],
  [
    ['plume', 123, 35, 1, 0, gold],
    ['lotus', 222, 53, 1, 0, red],
    ['plume', 321, 35, 1, 0, gold, true],
    ['vine', 24, 286, 1, 0, red],
    ['vine', 420, 286, 1, 0, red, true],
    ['sidePlume', 54, 471, 1, 0, red],
    ['sidePlume', 390, 471, 1, 0, red, true],
    ['paisley', 66, 630, 1, 0, red],
    ['marigold', 60, 724, 0.99, -8, red],
    ['scroll', 122, 775, 1, 0, red],
    ['paisley', 378, 630, 1, 0, red, true],
    ['marigold', 384, 724, 0.99, -8, red, true],
    ['scroll', 322, 775, 1, 0, red, true],
  ],
  [
    ['compass', 83, 31, 0.8, 0, cream],
    ['crown', 222, 55, 1, 0, ink],
    ['compass', 361, 31, 0.8, 0, cream],
    ['rays', 33, 282, 1, 0, ink],
    ['rays', 411, 282, 1, 0, ink, true],
    ['compass', 82, 449, 0.93, 0, cream],
    ['compass', 362, 449, 0.93, 0, cream],
    ['compass', 83, 606, 0.56, 0, cream],
    ['saxophone', 58, 696, 0.91, -10, ink],
    ['compass', 359, 607, 0.56, 0, cream],
    ['bass', 382, 700, 0.95, 10, ink],
  ],
]

const bands = [
  ['var(--hardware-lamp-core)', 165],
  ['var(--hardware-brass-stripe)', 130],
  ['var(--hardware-red-stripe)', 100],
  ['var(--hardware-ivory)', 72],
  ['var(--hardware-phosphor-shade)', 48],
  ['var(--hardware-ivory)', 19],
] as const

export function GroovePrint({ offset }: { offset: number }) {
  return (
    <g strokeLinecap="butt" opacity=".91">
      {bands.map(([stroke, width], i) => {
        const t = Math.min(1, Math.abs(offset) * (1 + i * 0.085))
        return (
          <path
            key={width}
            d="M 425 -90 C 310 30 30 3 -15 245 S 204 393 165 535 S -18 641 9 880 M 245 894 C 245 732 502 774 411 566 S 283 463 505 203"
            stroke={stroke}
            strokeWidth={width * (1 - t)}
            transform={`translate(${offset * (85 + i * 9)} ${t * 120})`}
          />
        )
      })}
    </g>
  )
}

export function StationPrint({ position, band = allStations }: { position: number; band?: number[] }) {
  function offsetFor(station: number) {
    const index = band.indexOf(station)
    return index < 0 ? Infinity : distance(index - position, band.length)
  }
  return (
    <svg
      viewBox="0 0 444 800"
      aria-hidden="true"
      className="absolute inset-0 size-full pointer-events-none"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {Math.abs(offsetFor(4)) < 1 && <GroovePrint offset={offsetFor(4)} />}
      {prints.map((motifs, station) => {
        const offset = offsetFor(station)
        if (Math.abs(offset) >= 1) return null
        return (
          <g key={station}>
            {motifs.map(([shape, x, y, size, angle, color, mirror], i) => {
              const phase = Math.min(1, Math.max(0, (Math.abs(offset) - (i % 4) * 0.055) / 0.835))
              const travel = phase * phase * (3 - 2 * phase)
              const side = Math.sign(offset)
              const dx = (i % 2 ? 1 : -1) * (32 + (i % 5) * 12) * travel
              const dy = (y < 420 ? -1 : 1) * (38 + (i % 3) * 14) * travel
              const turn = side * (i % 2 ? 125 : -85) * travel
              return (
                <g
                  key={i}
                  color={color}
                  transform={`translate(${x + side * dx} ${y + dy}) scale(${mirror ? -1 : 1} 1) rotate(${angle + turn}) scale(${size * (1 - travel * travel)})`}
                >
                  {shapes[shape]}
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}
