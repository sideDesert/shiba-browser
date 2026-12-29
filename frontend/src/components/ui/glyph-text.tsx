import { observeSize } from '../../lib/observe-size'
import { type ReactNode, memo, useEffect, useId, useRef, useState } from 'react'
import { matrixPath } from './matrix-path'

const glyphTextClasses = `glyph-text inline-flex max-w-full align-middle [filter:drop-shadow(0_0_var(--bloom)_currentColor)]
  data-[emphasis=peak]:text-(--screen-peak)
  [&_svg]:block [&_svg]:w-full [&_svg]:h-auto`

const glyphMarqueeClasses = `glyph-marquee flex overflow-hidden min-w-0 text-left whitespace-nowrap py-(--space-6) -my-(--space-6)
  motion-reduce:overflow-x-auto [&:hover_.screen-pass]:[animation-play-state:paused]
  motion-safe:data-[moving]:[&_.screen-pass]:mr-[calc(12_*_var(--pitch))]
  motion-safe:data-[moving]:[&_.screen-pass]:animate-[screen-scroll_0s_linear_infinite]
  [.shiba-screen[data-size=compact]_&:not([data-moving])]:overflow-clip
  [.shiba-screen[data-size=compact]_&:not([data-moving])]:[overflow-clip-margin:var(--space-6)]
  motion-safe:[.shiba-screen[data-size=compact]_&[data-moving]]:overflow-visible
  motion-safe:[.shiba-screen[data-size=compact]_&[data-moving]]:[clip-path:inset(0_calc(-1_*_var(--space-6)))]`

const screenPassClasses = "screen-pass grid flex-none min-w-full w-max motion-reduce:[&[aria-hidden]]:hidden"

const columns: Record<string, number[]> = {
  A: [126,9,9,9,126], B: [127,73,73,73,54], C: [62,65,65,65,34], D: [127,65,65,34,28],
  E: [127,73,73,73,65], F: [127,9,9,9,1], G: [62,65,73,73,122], H: [127,8,8,8,127],
  I: [65,65,127,65,65], J: [32,64,65,63,1], K: [127,8,20,34,65], L: [127,64,64,64,64],
  M: [127,2,12,2,127], N: [127,4,8,16,127], O: [62,65,65,65,62], P: [127,9,9,9,6],
  Q: [62,65,81,33,94], R: [127,9,25,41,70], S: [38,73,73,73,50], T: [1,1,127,1,1],
  U: [63,64,64,64,63], V: [31,32,64,32,31], W: [63,64,56,64,63], X: [99,20,8,20,99],
  Y: [3,4,120,4,3], Z: [97,81,73,69,67],
  a: [32,84,84,84,120], b: [127,72,68,68,56], c: [56,68,68,68,40], d: [56,68,68,72,127],
  e: [56,84,84,84,24], f: [8,126,9,1,2], g: [12,82,82,82,62], h: [127,8,4,4,120],
  i: [0,68,125,64,0], j: [32,64,68,61,0], k: [127,16,40,68,0], l: [0,65,127,64,0],
  m: [124,4,120,4,120], n: [124,8,4,4,120], o: [56,68,68,68,56], p: [126,18,18,18,12],
  q: [12,18,18,20,126], r: [124,8,4,4,8], s: [72,84,84,84,36], t: [4,63,68,64,32],
  u: [60,64,64,32,124], v: [28,32,64,32,28], w: [60,64,48,64,60], x: [68,40,16,40,68],
  y: [12,80,80,80,60], z: [68,100,84,76,68],
  0: [62,81,73,69,62], 1: [0,66,127,64,0], 2: [98,81,73,73,70], 3: [34,65,73,73,54],
  4: [24,20,18,127,16], 5: [39,69,69,69,57], 6: [62,73,73,73,50], 7: [1,113,9,5,3],
  8: [54,73,73,73,54], 9: [38,73,73,73,62],
  ア: [1,65,61,9,7], イ: [8,8,124,2,1], ウ: [14,66,67,34,30], エ: [66,66,126,66,66], オ: [34,18,74,127,2],
  カ: [66,34,31,66,126], キ: [18,19,62,82,18], ク: [8,70,66,34,30], ケ: [8,7,66,62,2], コ: [66,66,66,66,126],
  サ: [4,79,68,63,4], シ: [69,74,64,32,28], ス: [66,34,18,42,70], セ: [4,63,68,68,76], ソ: [2,68,64,32,30],
  タ: [8,70,74,50,30], チ: [10,74,62,9,9], ツ: [6,64,70,32,30], テ: [4,69,61,5,4], ト: [0,127,8,16,32],
  ナ: [4,68,63,4,4], ニ: [64,66,66,66,64], ヌ: [65,37,25,37,3], ネ: [34,18,123,22,34], ノ: [64,32,16,12,3],
  ハ: [64,56,0,6,120], ヒ: [63,72,72,68,68], フ: [2,66,34,18,14], ヘ: [8,4,8,16,32], ホ: [36,20,127,20,36],
  マ: [2,18,34,82,14], ミ: [33,37,37,74,64], ム: [96,88,70,32,64], メ: [68,40,16,44,3], モ: [9,63,73,73,65],
  ヤ: [4,7,124,20,12], ユ: [64,66,66,126,64], ヨ: [66,74,74,74,126],
  ラ: [4,69,69,37,28], リ: [15,64,64,32,31], ル: [64,62,0,127,32], レ: [63,32,16,8,4], ロ: [126,66,66,66,126],
  ワ: [14,66,66,34,30], ヰ: [18,30,18,127,18], ヱ: [66,66,122,74,70], ヲ: [1,69,69,37,31], ン: [65,66,64,32,30],
  ァ: [4,68,60,12], ィ: [32,16,120,4], ゥ: [24,76,72,56], ェ: [72,120,72], ォ: [40,24,124,8],
  ャ: [8,28,104,24], ュ: [64,72,120,64], ョ: [72,88,120], ッ: [24,64,88,56], ヮ: [24,72,72,56],
  ヵ: [72,60,72,120], ヶ: [16,76,56,8], 'ー': [8,8,8,8,8], '・': [8], '\u3099': [1,2,1,2], '\u309a': [2,5,2],
  製: [1206, 1173, 703, 1941, 1206, 1216, 398, 640, 656, 1424, 1183],
  '✦': [8,28,127,28,8], '!': [95], '?': [2,1,81,9,6], '>': [65,34,20,8], '<': [8,20,34,65],
  '(': [28,34,65], ')': [65,34,28], '=': [20,20,20,20,20], ';': [80,48],
  '‘': [3], '’': [3], '"': [3,0,3], '“': [3,0,3], '”': [3,0,3], '·': [8], '•': [8,28,8],
  '–': [8,8,8,8,8], '—': [8,8,8,8,8,8,8], '→': [8,8,42,28,8], '←': [8,28,42,8,8],
  '#': [20,62,20,62,20], '&': [54,73,85,34,80], '*': [20,8,62,8,20], '|': [127], '°': [2,5,2],
  '[': [127,65,65], ']': [65,65,127],
  '@': [62,65,93,85,94], '_': [64,64,64,64,64], '+': [8,8,62,8,8], "'": [3],
  '%': [99,19,8,100,99], ' ': [0,0,0], ':': [0,34,0], '.': [64], ',': [64,32], '-': [8,8,8], '/': [96,16,8,4,3],
}

const MatrixText = memo(function MatrixText({ children }: { children: string }) {
  const dots = useId()
  const cells: number[] = []
  const denseOffsets: number[] = []
  const extra: { x: number; char: string }[] = []
  const text = Array.from(children.normalize('NFKC'), char => char >= 'ァ' && char <= 'ヿ' ? char.normalize('NFD') : char).join('')
  for (const char of text) {
    const glyph = columns[char]
    if (cells.length) cells.push(0)
    if (!glyph) {
      extra.push({ x: cells.length, char })
      cells.push(...Array(7).fill(0))
    } else if (glyph === columns.製) {
      denseOffsets.push(cells.length)
      cells.push(...Array(7).fill(0))
    } else cells.push(...glyph)
  }
  return <span className="screen-glyphs inline-flex max-w-full"
    style={{ width: 'calc(var(--pitch) * ' + cells.length + ')' }}>
    <span className="sr-only">{children}</span>
    <svg viewBox={'0 0 ' + cells.length + ' 7'} aria-hidden="true">
      {extra.length > 0 && <>
        <defs>
          <pattern id={dots} patternUnits="userSpaceOnUse" width=".5" height=".5">
            <circle cx=".25" cy=".25" r=".22" fill="currentColor" />
          </pattern>
        </defs>
        {extra.map(({ x, char }) => <text key={x} x={x + 3.5} y="6" textAnchor="middle"
          fontSize="7" fontWeight="bold" fill={'url(#' + dots + ')'}>{char}</text>)}
      </>}
      <path d={matrixPath(cells)} stroke="currentColor" strokeWidth=".76" strokeLinecap="round" />
      {denseOffsets.map(x => <path key={x} transform={'translate(' + x + ' 0) scale(' + 7 / 11 + ')'}
        d={matrixPath(columns.製, 11)} stroke="currentColor" strokeWidth=".9" strokeLinecap="round" />)}
    </svg>
  </span>
})

export function GlyphText({ children, emphasis = 'normal', scroll = false }: {
  children: string
  emphasis?: 'normal' | 'peak'
  scroll?: boolean
}) {
  if (!children) return null
  const text = <span className={glyphTextClasses} data-emphasis={emphasis}><MatrixText>{children}</MatrixText></span>
  return scroll ? <GlyphMarquee>{text}</GlyphMarquee> : text
}

export function GlyphParagraph({ children }: { children: string }) {
  if (!children.includes(' ')) return <GlyphText>{children}</GlyphText>
  return <>
    <span className="sr-only">{children}</span>
    <span className="flex flex-wrap gap-(--space-8)" aria-hidden="true">
      {children.split(' ').filter(Boolean).map((word, i) => <GlyphText key={i}>{word}</GlyphText>)}
    </span>
  </>
}

export function GlyphMarquee({ children, onlyOverflow = false }: { children: ReactNode; onlyOverflow?: boolean }) {
  const viewport = useRef<HTMLSpanElement>(null)
  const pass = useRef<HTMLSpanElement>(null)
  const [steps, setSteps] = useState(0)
  useEffect(() => {
    const content = pass.current
    const frame = viewport.current
    if (!content || !frame) return
    return observeSize(() => {
      const pitch = parseFloat(getComputedStyle(content).getPropertyValue('--pitch'))
      const fits = content.offsetWidth <= frame.clientWidth
      setSteps(onlyOverflow && fits ? 0 : Math.round(content.offsetWidth / pitch) + 12)
    }, frame, content)
  }, [onlyOverflow])
  const timing = steps ? { animationDuration: steps / 7 + 's', animationTimingFunction: 'steps(' + steps + ')' } : undefined
  return <span className={glyphMarqueeClasses} ref={viewport} data-moving={steps > 0 || undefined}>
    <span className={screenPassClasses} ref={pass} style={timing}>{children}</span>
    {steps > 0 && <span className={screenPassClasses} style={timing} aria-hidden="true">{children}</span>}
  </span>
}
