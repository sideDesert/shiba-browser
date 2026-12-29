import { memo, useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { Button } from '../../components/ui/button'
import { Gradient } from '../../shared/gradient'
import { soundEnabled } from '../../shared/audio/use-sound'
import tickUrl from './tick.wav?inline'
import clickUrl from './click.wav'
import tuneUrl from './tune.wav'
import scribbleUrl from './scribble.wav'

const samples = { click: clickUrl, tune: tuneUrl, scribble: scribbleUrl }
let ticks: { context: AudioContext; sample: Promise<AudioBuffer> } | undefined
export function prepareTicks() {
  if (!ticks) {
    const context = new AudioContext()
    const bytes = Uint8Array.from(atob(tickUrl.split(',')[1]), (value) => value.charCodeAt(0))
    ticks = { context, sample: context.decodeAudioData(bytes.buffer) }
  }
  if (ticks.context.state === 'suspended') void ticks.context.resume()
  return ticks
}
async function tick(count: number, volume: number) {
  if (!volume || !soundEnabled('all') || !soundEnabled('dial')) return
  const { context, sample } = prepareTicks()
  const buffer = await sample
  const gain = context.createGain()
  gain.gain.value = volume / 100
  gain.connect(context.destination)
  const start = context.currentTime
  for (let i = 0; i < count; i++) {
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(gain)
    source.start(start + i * Math.min(0.012, 0.055 / count))
  }
}
const pool = new Map<string, HTMLAudioElement[]>()
export function playCue(cue: keyof typeof samples, volume: number) {
  if (!volume || !soundEnabled('all') || !soundEnabled('dial')) return
  const voices = pool.get(cue) || []
  let voice = cue === 'scribble' ? voices[0] : voices.find((audio) => audio.paused)
  if (!voice) {
    if (voices.length >= 4) return
    voice = new Audio(samples[cue])
    voices.push(voice)
    pool.set(cue, voices)
  }
  voice.volume = volume / (cue === 'tune' ? 250 : 100)
  voice.currentTime = 0
  void voice.play().catch(() => {})
  return voice
}

const rim = Array.from({ length: 72 }, (_, i) => i * 5)
const ticksPerStation = 3
const marks = Array.from({ length: 48 }, (_, i) => i * 7.5)
const ivory = 'var(--hardware-ivory)'
const light = 'var(--meridian-key-light)'
const dark = 'var(--hardware-steel-recess)'
const edge = 'var(--lounge-case-edge-light)'
const honey = 'var(--lounge-case-light-stop-1)'
const cream = 'var(--lounge-case-light-stop-4)'
const brass = 'var(--lounge-case-light-stop-6)'
const black = 'var(--screen-bezel)'

export const WheelFace = memo(function WheelFace() {
  const id = useId()
  const paint = (name: string) => `url(#${id}-${name})`
  return (
    <svg
      viewBox="0 0 224 224"
      className="absolute inset-0 size-full pointer-events-none overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <Gradient
          id={id + '-rim'}
          x2=".28"
          y2="1"
          stops={[
            [0, light],
            [0.35, ivory],
            [0.78, brass],
            [1, honey],
          ]}
        />
        <Gradient
          id={id + '-lip'}
          x2=".23"
          y2="1"
          stops={[
            [0, edge],
            [0.33, honey],
            [0.7, ivory],
            [1, light],
          ]}
        />
        <Gradient
          id={id + '-face'}
          radial
          cx=".35"
          cy=".24"
          r=".82"
          stops={[
            [0, light],
            [0.58, cream],
            [0.91, ivory],
            [0.985, brass],
            [1, honey],
          ]}
        />
        <Gradient
          id={id + '-socket'}
          x2=".2"
          y2="1"
          stops={[
            [0, edge],
            [0.3, honey],
            [0.72, ivory],
            [1, light],
          ]}
        />
        <Gradient
          id={id + '-cap'}
          radial
          cx=".38"
          cy=".16"
          r=".85"
          stops={[
            [0, 'var(--hardware-steel-face)'],
            [0.45, 'var(--hardware-steel-shadow)'],
            [0.95, dark],
            [1, black],
          ]}
        />
        <Gradient
          id={id + '-gleam'}
          vertical
          stops={[
            [0, 'var(--hardware-steel-glint)'],
            [0.32, dark],
            [1, black],
          ]}
        />
        <filter id={id + '-grain'} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".86" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <g transform="translate(112 112)">
        <circle cy="4" r="109" fill={edge} />
        <circle r="110" fill={paint('rim')} />
        <circle r="104" fill={paint('lip')} stroke={light} strokeWidth="1" />
        <circle r="101.5" fill={paint('rim')} />
        <circle r="99.5" fill={paint('lip')} />
        <circle cy="1" r="98" fill={light} />
        <circle r="97.5" fill={paint('face')} />
        <circle cy="1" r="46" fill={light} />
        <circle r="46" fill={paint('socket')} />
        <circle r="43" fill={black} />
        <circle cy="1" r="40.5" fill={paint('gleam')} />
        <circle cy="1.5" r="39" fill={paint('cap')} />
        <circle r="97" filter={paint('grain')} opacity=".19" className="mix-blend-overlay" />
      </g>
      <g fill={dark}>
        <text x="112" y="47" textAnchor="middle" fontSize="15" fontWeight="800">
          MENU
        </text>
        <g textAnchor="middle" fontSize="12" fontWeight="800">
          <text x="46" y="116">CH−</text>
          <text x="178" y="116">CH+</text>
        </g>
        <path d="M100 177l11 7-11 7zM115 177h4v14h-4zM122 177h4v14h-4z" />
      </g>
    </svg>
  )
})
export const Ring = memo(function Ring() {
  const id = useId()
  return (
    <svg viewBox="0 0 224 224" className="size-full overflow-visible" aria-hidden="true">
      <defs>
        <g id={id}>
          <path d="M108.2 9L108.7 1.8L110 0H114L115.3 1.8L115.8 9Z" fill={ivory} />
          <path d="M108.2 9L108.7 1.8L110 0L110.3 7.4Z" fill={light} />
          <path d="M114 0L115.3 1.8L115.8 9L113.7 7.4Z" fill={honey} />
          <path d="M108.2 9L110.3 7.4H113.7L115.8 9Z" fill={light} />
          <path d="M110 .5H114" stroke={light} />
        </g>
      </defs>
      {rim.map((angle) => (
        <use key={angle} href={'#' + id} transform={`rotate(${angle} 112 112)`} />
      ))}
      {marks.map((angle) => (
        <path
          key={angle}
          transform={`rotate(${angle} 112 112)`}
          d={angle % 30 ? 'M112 17v6' : 'M112 16v12'}
          strokeWidth={angle % 30 ? 1.7 : 3}
          stroke={angle ? dark : 'var(--hardware-red-stripe)'}
        />
      ))}
      <circle cx="112" cy="7" r="3" fill="var(--hardware-red-stripe)" />
    </svg>
  )
})

const keys = {
  menu: ['Station menu', 'top-[3%] left-[35%]'],
  prev: ['Previous station', 'top-[35%] left-[3%]'],
  next: ['Next station', 'top-[35%] right-[3%]'],
  play: ['Pause radio', 'bottom-[3%] left-[35%]'],
  center: ['Tune station, hold to adjust volume', 'top-[31%] left-[31%]'],
}
export type Key = keyof typeof keys

const pressTransform: Record<Key, string> = {
  menu: 'rotateX(6deg)',
  prev: 'rotateY(-6deg)',
  next: 'rotateY(6deg)',
  play: 'rotateX(-6deg)',
  center: 'scale(.975)',
}
type DialProps = {
  stationCount: number
  position: number
  silent: boolean
  volume: number
  onKey: (key: Key) => void
  onTurn: (delta: number) => void
  onRelease: () => void
  onVolume: (volume: number) => void
}
type Drag = {
  id: number
  x: number
  y: number
  originX: number
  originY: number
  last: number | null
  key?: Key
  moved: boolean
  turned: boolean
  timer?: number
  level?: number
}

export function Dial({ stationCount, position, silent, volume, onKey, onTurn, onRelease, onVolume }: DialProps) {
  const degreesPerStation = 360 / stationCount
  const [volumeAngle, setVolumeAngle] = useState(0)
  const angle = position * degreesPerStation + volumeAngle
  const held = useRef<Drag | null>(null)
  const mark = Math.round((angle * ticksPerStation) / degreesPerStation)
  const notch = useRef(mark)
  const scrolling = useRef<number | undefined>(undefined)
  const [pressed, setPressed] = useState<Key>()
  useEffect(
    () => () => {
      clearTimeout(scrolling.current)
      if (held.current) clearTimeout(held.current.timer)
    },
    [],
  )
  useEffect(() => {
    const count = Math.abs(mark - notch.current)
    if (count && count <= ticksPerStation) void tick(count, volume)
    notch.current = mark
  }, [mark, volume])
  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.button || !e.isPrimary || held.current) return
    const box = e.currentTarget.getBoundingClientRect()
    const x = box.left + box.width / 2,
      y = box.top + box.height / 2
    const button = (e.target as HTMLElement).closest('button')
    const key = button ? (button.dataset.key as Key) : undefined
    const drag: Drag = {
      id: e.pointerId,
      x,
      y,
      originX: e.clientX,
      originY: e.clientY,
      key,
      moved: false,
      turned: false,
      last: Math.atan2(e.clientY - y, e.clientX - x),
    }
    prepareTicks()
    held.current = drag
    setPressed(key)
    clearTimeout(scrolling.current)
    if (key === 'center')
      drag.timer = window.setTimeout(() => {
        drag.level = volume
        drag.last = null
        onVolume(volume)
      }, 340)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const drag = held.current
    if (!drag || drag.id !== e.pointerId) return
    if (!drag.moved && Math.hypot(e.clientX - drag.originX, e.clientY - drag.originY) >= 4) {
      drag.moved = true
      setPressed(undefined)
    }
    if (drag.key === 'center' && drag.level === undefined) return
    const a = Math.atan2(e.clientY - drag.y, e.clientX - drag.x)
    const delta = drag.last === null ? 0 : a - drag.last
    drag.last = a
    const radians = Math.atan2(Math.sin(delta), Math.cos(delta))
    if (!radians) return
    drag.turned = true
    if (drag.level !== undefined) {
      setVolumeAngle((value) => value + (radians * 180) / Math.PI)
      drag.level = Math.min(100, Math.max(0, drag.level + radians * 25))
      onVolume(Math.round(drag.level))
    } else onTurn((radians * 180) / (Math.PI * degreesPerStation))
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    const drag = held.current
    if (!drag || drag.id !== e.pointerId) return
    clearTimeout(drag.timer)
    held.current = null
    setPressed(undefined)
    if (drag.level !== undefined) {
      notch.current = Math.round(position * ticksPerStation)
      setVolumeAngle(0)
    }
    const tap = !drag.moved && drag.level === undefined && e.type === 'pointerup' && drag.key
    if (!tap || drag.turned) onRelease()
    if (tap) onKey(tap)
  }
  return (
    <div
      data-dial=""
      className="relative aspect-square touch-none select-none cursor-grab active:cursor-grabbing rounded-circle"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onWheel={(e) => {
        if (e.ctrlKey || held.current) return
        const delta = Math.max(-1, Math.min(1, (e.deltaY || e.deltaX) / 100))
        onTurn(delta)
        clearTimeout(scrolling.current)
        scrolling.current = window.setTimeout(onRelease, 100)
      }}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-circle motion-reduce:transform-none! motion-safe:transition-[transform,box-shadow] ease-(--ease-control) ${pressed
          ? 'duration-[calc(var(--duration-control)/4)] shadow-[0_.4cqw_.6cqw_var(--hardware-shade-136)]'
          : 'duration-(--duration-control) shadow-[.35cqw_1.4cqw_.7cqw_var(--hardware-shade-136),1.1cqw_2.7cqw_3.4cqw_var(--hardware-shade-136)]'}`}
        style={{ transform: pressed ? `perspective(100cqw) translateY(1%) ${pressTransform[pressed]}` : undefined }}
      >
        <WheelFace />
        <div data-ring="" className="absolute inset-0 pointer-events-none" style={{ transform: `rotate(${angle}deg)` }}>
          <Ring />
        </div>
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-circle pointer-events-none
          [mask-image:radial-gradient(closest-side,transparent_91%,var(--hardware-ink)_93%)]
          bg-linear-to-br from-(--hardware-glint-204) via-transparent via-40% to-(--hardware-shade-153)"
        />
      </div>
      {(Object.keys(keys) as Key[]).map((key) => (
        <div
          key={key}
          className={`absolute grid aspect-square ${key === 'center' ? 'w-[38%]' : 'w-[30%]'} ${keys[key][1]}`}
        >
          <Button
            size="row"
            data-key={key}
            className="border-0 bg-transparent rounded-circle cursor-pointer not-focus-visible:outline-none focus-visible:outline-2"
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') setPressed(key)
            }}
            onKeyUp={() => setPressed(undefined)}
            onBlur={() => { if (!held.current) setPressed(undefined) }}
            aria-label={key === 'play' && silent ? 'Resume radio' : keys[key][0]}
            onClick={(e) => {
              if (!e.detail) onKey(key)
            }}
          />
        </div>
      ))}
    </div>
  )
}
