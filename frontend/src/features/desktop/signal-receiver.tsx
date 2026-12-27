import { observeSize } from '../../lib/observe-size'
import { matrixDot, matrixPath } from '../../components/ui/matrix-path'
import { coastline } from './receiver-terrain'
import { waves, type Wave } from './station-waves'
import { useEffect, useRef } from 'react'
import { Button } from '../../components/ui/button'
import { GlyphText } from '../../components/ui/glyph-text'
import { useHardwareSound } from '../../shared/audio/use-sound'
import type { WeatherCondition } from './weather'

export const stations = [
  { name: 'Bellweather', wave: waves.bellweather, x: 48, y: 41, strength: 4, weather: 'Sunny', report: 'Factory shift ends at dusk.' },
  { name: 'Port Clementine', wave: waves.clementine, x: 72, y: 69, strength: 5, weather: 'Second sunset', report: 'Second sunset at 7:42 PM.' },
  { name: 'Mount April', wave: waves.april, x: 67, y: 21, strength: 3, weather: 'Cloudy', report: 'Cloud cover above the peak.' },
  { name: 'Western Array', wave: waves.western, x: 19, y: 56, strength: 2, weather: 'Wind', report: 'A new carrier to the west.' },
  { name: 'Unknown', wave: waves.weak, x: 6, y: 81, strength: 1, weather: 'Sunny', report: '34 C / DRY' },
] satisfies { name: string; wave: Wave; x: number; y: number; strength: number; weather: WeatherCondition; report: string }[]

export function Matrix({ wave, active = true }: { wave?: Wave; active?: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (!active) return
    const svg = ref.current!
    const [background, foreground] = svg.children
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let timer: number | undefined
    let time = 0
    const redraw = () => {
      clearInterval(timer)
      if (wave && document.hidden) return
      const pitch = parseFloat(getComputedStyle(svg).getPropertyValue('--pitch'))
      const width = Math.max(2, Math.floor(svg.clientWidth / pitch))
      const height = Math.max(2, Math.floor(svg.clientHeight / pitch))
      svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height)
      if (!wave) {
        const { land, shore } = coastline(width, height)
        background.setAttribute('d', land)
        foreground.setAttribute('d', shore)
        return
      }
      const mid = Math.floor(height / 2)
      let grid = ''
      for (let y = 0; y < height; y++) {
        const step = (y - mid) % 10 === 0 ? 1 : 12
        for (let x = 0; x < width; x += step) grid += matrixDot(x, y)
      }
      background.setAttribute('d', grid)
      const draw = () => {
        let trace = ''
        let previous = 0
        for (let x = 0; x < width; x++) {
          const row = Math.round(mid - (mid - 1) * wave(x / (width - 1), time))
          if (x) {
            const step = Math.sign(row - previous)
            while (Math.abs(row - previous) > 1) {
              previous += step
              trace += matrixDot(x, previous)
            }
          }
          trace += matrixDot(x, row)
          previous = row
        }
        foreground.setAttribute('d', trace)
        time += .1
      }
      draw()
      if (!motion.matches) timer = window.setInterval(draw, 100)
    }
    const stopObserving = observeSize(redraw, svg)
    if (wave) {
      motion.addEventListener('change', redraw)
      document.addEventListener('visibilitychange', redraw)
    }
    return () => {
      stopObserving()
      clearInterval(timer)
      motion.removeEventListener('change', redraw)
      document.removeEventListener('visibilitychange', redraw)
    }
  }, [wave, active])
  return <svg ref={ref} className={wave ? `
    receiver-scope contain-size size-full min-h-[85px] max-[630.01px]:min-h-[56px] max-[630.01px]:h-[56px]
    receiver-matrix
  ` : 'receiver-matrix'} aria-hidden="true" stroke="currentColor" strokeWidth={wave ? '.9' : '.85'} strokeLinecap="round">
    <path opacity={wave ? '.14' : '.29'} />
    <path className="receiver-lit signal-glow" />
  </svg>
}

export function SignalMap({ selected, onTune }: ReceiverProps) {
  return <div className={`
    receiver-map instrument-divider pr-(--space-16) relative min-h-[120px] [&>svg]:absolute [&>svg]:inset-0
    [&>svg]:size-full max-[630.01px]:border-r-0 max-[630.01px]:pr-0 max-[630.01px]:min-h-[104px]
  `}>
    <Matrix />
    {stations.map(({ name, x, y }, index) =>
      <span key={name} className="receiver-marker absolute" style={{ left: x + '%', top: y + '%' }}>
        <Button size="hardware" aria-label={'Locate ' + name} aria-pressed={selected === index}
          onClick={() => onTune(index)}>
          <svg viewBox="0 0 9 9" width="18" height="18" aria-hidden="true">
            <path stroke="currentColor" strokeLinecap="round" strokeWidth=".94"
              d={matrixPath(selected === index ? [16,16,16,16,511,16,16,16,16] : [0,0,0,16,56,16,0,0,0], 9)} />
          </svg>
        </Button>
      </span>)}
  </div>
}

type ReceiverProps = { selected: number; onTune: (index: number) => void }

export function SignalReceiver({ selected, onTune, unlocked, active }: ReceiverProps & { unlocked: boolean; active: boolean }) {
  const play = useHardwareSound()
  const station = stations[selected]
  const hidden = station.name === 'Unknown'
  const locked = hidden && !unlocked
  function tune(index: number) {
    if (selected === index) return
    play('tune')
    onTune(index)
  }
  return <div className={`
    signal-receiver h-full grid gap-(--space-16) grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_300px] items-stretch
    max-[880.01px]:grid-cols-[1fr_300px] max-[630.01px]:grid-cols-1 max-[630.01px]:grid-rows-[1fr_auto_auto]
  `}>
    <SignalMap selected={selected} onTune={tune} />
    <div className={`
      receiver-trace instrument-divider pr-(--space-16) grid grid-cols-1 grid-rows-[minmax(0,1fr)_auto] min-w-0
      gap-(--space-12) max-[630.01px]:border-r-0 max-[630.01px]:pr-0
    `}>
      <Matrix active={active} wave={hidden && unlocked ? waves.clear : station.wave} />
      <div aria-live="polite" className="receiver-report text-center leading-none">
        <GlyphText>{locked ? 'Weak signal / Try west' : station.report}</GlyphText>
      </div>
    </div>
    <div className={`
      station-list grid content-center-safe max-[880.01px]:[grid-area:1_/_2_/_3_/_3]
      max-[630.01px]:[grid-area:auto]
    `}>
      {stations.map(({ name, strength }, index) => <Button key={name} size="display"
        aria-pressed={index === selected} aria-label={name} onClick={() => tune(index)}>
        <span className={`
          station-arrow size-0 [border-block:5px_solid_transparent] [border-left:8px_solid_currentColor] opacity-0
          [[aria-pressed=true]_&]:opacity-100 [[aria-pressed=true]_&]:[filter:drop-shadow(0_0_3px_currentColor)]
        `} />
        <GlyphText>{name.toUpperCase()}</GlyphText>
        <span className="signal-meter flex ml-auto gap-(--space-3)" aria-hidden="true">
          {[1, 2, 3, 4, 5].map(level =>
            <i key={level} className="indicator bg-(--screen-dormant) w-[5px] h-[11px]" data-lit={level <= (unlocked && name === 'Unknown' ? 5 : strength)} />)}
        </span>
      </Button>)}
    </div>
  </div>
}
