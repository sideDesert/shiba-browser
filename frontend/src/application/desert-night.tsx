import { observeSize } from '../lib/observe-size'
import { useEffect, useRef, useState } from 'react'

const cactus = [
  '      .-.',
  '      |:|',
  '      |:|  .-.',
  ' .-.  |:|  |:|',
  ' |:|  |:|  |:|',
  ' |:|  |:|__|:|',
  ' |:|  |:...._/',
  ' |:|__|:|',
  " \\.... :|",
  "  '---|:|",
  '      |:|',
  '      |:|',
  '    \\ |:| /',
  "  .-''---''-.",
]

function landscape(cols: number, rows: number) {
  const layers = Array.from({ length: 6 }, () => Array.from({ length: rows }, () => Array<string>(cols).fill(' ')))
  function put(layer: number, x: number, y: number, char: string) {
    if (x < 0 || x >= cols || y < 0 || y >= rows) return
    for (const grid of layers) grid[y][x] = ' '
    layers[layer][y][x] = char
  }

  let seed = 42
  function random() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }

  const horizon = Math.floor(rows * .72)
  const radius = Math.min(cols / 9, rows * .17)
  for (let y = 0; y < horizon; y++) {
    for (let x = 0; x < cols; x++) {
      const dx = (x - cols * .73) / radius
      const dy = (y - rows * .26) * 2 / radius
      if (Math.hypot(dx, dy) < 1) {
        if (Math.hypot(dx - .44, dy + .28) > .94) put(5, x, y, random() < .8 ? '@' : '%')
      } else if (random() < .032) {
        put(Math.floor(random() * 3), x, y, random() < .84 ? '.' : random() < .5 ? '+' : '*')
      }
    }
  }

  for (let x = 0; x < cols; x++) {
    const u = x / cols
    const ridge = Math.round(horizon - rows * (.055 + .04 * Math.sin(23*u) + .025 * Math.cos(49*u)) - random())
    for (let y = ridge; y < horizon; y++) put(3, x, y, y === ridge ? '^' : random() < .5 ? '.' : ':')
    for (const [center, height, width] of [[.58,.19,.042], [.66,.14,.016], [.94,.24,.07], [.03,.2,.05]]) {
      const d = Math.abs(u - center) - width
      const top = horizon - Math.floor(rows * height)
      for (let y = top; y < horizon; y++) {
        const slope = (y - top) / (horizon - top)
        if (d > .015*slope + .085*slope**5) continue
        const lit = u > center + width * .42
        put(4, x, y, y === top ? '_' : lit ? '|:/'[x % 3] : random() < .22 ? ':' : ' ')
      }
    }
    const dune = Math.round(rows * (.79 + .05*Math.sin(8*u - 2) + .02*Math.sin(15*u)))
    for (let y = horizon; y < rows; y++) {
      const edge = y === dune || y === horizon
      put(y === dune ? 5 : 3, x, y, edge ? '___.,'[Math.floor(random()*5)] : random() < .09 ? '.-'[x%2] : ' ')
    }
  }

  function plant(center: number, base: number, art: string[]) {
    art.forEach((line, i) => {
      for (let j = line.length - line.trimStart().length; j < line.length; j++) {
        put(5, Math.floor(center * cols) + j - Math.floor(art[art.length - 1].length / 2), base - art.length + i, line[j])
      }
    })
  }
  plant(.21, Math.floor(rows * .87), cactus)
  plant(.81, Math.floor(rows * .8), ['   _', '  | |', 'U | | U', ' \\| |/', '  | |', ' _|_|_ '])
  plant(.4, Math.floor(rows * .94), [' \\|/', '-\\|/-'])
  return layers.map(grid => grid.map(row => row.join('').trimEnd()).join('\n'))
}

export function DesertNight() {
  const scene = useRef<HTMLDivElement>(null)
  const [layers, setLayers] = useState<string[]>([])
  useEffect(() => {
    const node = scene.current!
    let cols = 0
    let rows = 0
    return observeSize(([{ contentRect: { width, height } }]) => {
      if (!width || !height) return
      const pitch = parseFloat(getComputedStyle(node).lineHeight)
      const nextCols = Math.ceil(width * 2 / pitch)
      const nextRows = Math.ceil(height / pitch)
      if (cols === nextCols && rows === nextRows) return
      cols = nextCols
      rows = nextRows
      setLayers(landscape(cols, rows))
    }, node)
  }, [])
  return <div className={`
    sd-night z-1 absolute inset-0 overflow-hidden text-[length:clamp(9px,min(1.25cqw,2.8cqh),18px)]
    leading-[1.2] whitespace-pre [font-variant-ligatures:none]
    motion-reduce:animate-none! motion-reduce:*:animate-none!
  `} ref={scene} role="img" aria-label="Moonlit ASCII desert. Press any key or tap to return to the terminal.">
    {layers.map((layer, i) => <pre key={i}>{layer}</pre>)}
    <span className="sd-cloud absolute top-[17%] opacity-45">{'       _..---.._\n ...--\'         `--...__'}</span>
    <span className="sd-cloud absolute top-[17%] opacity-45">{'    .---.._\n .-\'       `---....'}</span>
    <span className="sd-meteor animate-[sd-shoot_26s_linear_4s_infinite] absolute top-[9%] left-[55%] opacity-0">*---··..</span>
  </div>
}
