import { GlyphText } from '../../../components/ui/glyph-text'
import { matrixDot } from '../../../components/ui/matrix-path'
import type { Badge } from '../../../features/lounge/identity'

export type ScreeningHost = { name: string; icon: Badge }

function pixels(rows: string[]) {
  return rows.map((row, y) => Array.from(row, (v, x) =>
    v === '#' ? matrixDot(x + (35 - row.length) / 2, y + (13 - rows.length) / 2) : '').join('')).join('')
}

const portraits: Record<Badge, string> = {
  maya: pixels([
    '.#...........#.',
    '.##.........##.',
    '.#.#.......#.#.',
    '.#..#######..#.',
    '#.............#',
    '#...#.....#...#',
    '#...#.....#...#',
    '#......#......#',
    '.#...##.##...#.',
    '..#.........#..',
    '...#########...',
  ]),
  theo: pixels([
    '.#############.',
    '#.............#',
    '#..#########..#',
    '#.#.........#.#',
    '#.#..#...#..#.#',
    '#..#########..#',
    '#.............#',
    '#...#######...#',
    '#..#.......#..#',
    '#.#.........#.#',
    '.#############.',
  ]),
  nina: pixels([
    '....####.....',
    '..####....#..',
    '.####....###.',
    '.###......#..',
    '####.........',
    '####.........',
    '#####.......#',
    '.#####.....##',
    '.###########.',
    '..#########..',
    '....#####....',
  ]),
  star: pixels([
    '.......#.......',
    '......###......',
    '.....#####.....',
    '###############',
    '..###########..',
    '...#########...',
    '....#######....',
    '...#########...',
    '...###...###...',
    '..##.......##..',
    '..#.........#..',
  ]),
  flower: pixels([
    '.....###.....',
    '....#####....',
    '.##.#####.##.',
    '#####...#####',
    '####..#..####',
    '..#..###..#..',
    '####..#..####',
    '#####...#####',
    '.##.#####.##.',
    '....#####....',
    '.....###.....',
  ]),
  leaf: pixels([
    '.........####',
    '.......######',
    '......#######',
    '####..######.',
    '#####.####...',
    '######.#.....',
    '.####.#......',
    '...###.......',
    '......#......',
    '......#......',
    '...#######...',
  ]),
}

const waves = [[7,6,6,6,7], [5,4,3,3,3,3,3,4,5], [3,2,1,1,0,0,0,0,0,1,1,2,3]]
  .map((wave, i) => wave.map((x, j) => [x, 34 - x].map(k => matrixDot(k, j + 4 - i * 2)).join('')).join(''))

export function Transmission({ host }: { host: ScreeningHost }) {
  const name = host.name.trim().toUpperCase()
  return <div className="absolute inset-0 grid justify-items-center brightness-150 motion-safe:animate-[aq-ignite_180ms_steps(3)_both]" aria-hidden>
    <svg viewBox="0 0 35 13" className="absolute top-[14%] w-[78%] h-[45%] [filter:drop-shadow(0_0_var(--bloom)_currentColor)]"
      stroke="currentColor" strokeWidth=".94" strokeLinecap="round">
      <path d={portraits[host.icon]} />
      {waves.map((d, i) => <path key={d} d={d} className="motion-safe:animate-[aq-broadcast_1.8s_steps(2)_infinite]"
        style={{ animationDelay: i * 150 + 'ms' }} />)}
    </svg>
    <span className="absolute top-[61%] flex justify-center w-[84%] overflow-clip [overflow-clip-margin:var(--space-4)] text-[length:20cqh] leading-none whitespace-nowrap [&_.glyph-text]:animate-none!">
      {name.length <= 8 && Array.from(name).every(c => "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .'-".includes(c))
        ? <span className="min-w-0 [&_.glyph-text]:w-full" style={{ width: Math.min(name.length, 5) * 21 + 'cqh' }}><GlyphText>{name}</GlyphText></span>
        : <span className="truncate">{host.name}</span>}
    </span>
  </div>
}
