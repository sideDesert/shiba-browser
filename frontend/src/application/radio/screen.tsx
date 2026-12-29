import { useEffect, useId, useRef, type PointerEvent, type Ref } from 'react'
import type { Status } from './use-radio-playback'
import { Button } from '../../components/ui/button'
import { DirectoryTitle } from './directory-title'
import { PaperFibers, SurfaceGrain } from './hardware'
import { Screw } from '../../features/desktop/screw'
import { allStations, distance, stations, wrap } from './stations'
import { playCue, prepareTicks } from './dial'
import covers from './stations.png'
import groove from './groove.png'
import editions from './editions.png'

const sheets = import.meta.env.SHIBA_RADIO_CROPS || {
  editions: { width: 1860, height: 846 },
  groove: { left: 0, top: 0, width: 1684, height: 934 },
}

const windows = [[83, 104, 334, 287], null, [991, 104, 339, 287], [1448, 104, 331, 287]]

export function StationWindow({ index }: { index: number }) {
  const crop = windows[index]
  if (!crop) return <Artwork index={index} />
  const [x, y, width, height] = crop
  const sheet = sheets.editions
  return (
    <div
      className="size-full bg-no-repeat"
      style={{
        backgroundImage: 'url(' + editions + ')',
        backgroundSize: `${(sheet.width / width) * 100}% ${(sheet.height / height) * 100}%`,
        backgroundPosition: `${(x / (sheet.width - width)) * 100}% ${(y / (sheet.height - height)) * 100}%`,
      }}
    />
  )
}

export function Artwork({ index }: { index: number }) {
  if (index === 4) {
    const { left, top, width, height } = sheets.groove
    return (
      <svg className="size-full" viewBox="142 102 353 322" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <image href={groove} x={left} y={top} width={width} height={height} />
      </svg>
    )
  }
  return (
    <div
      className="size-full bg-no-repeat bg-[length:202%_auto]"
      style={{
        backgroundImage: 'url(' + covers + ')',
        backgroundPosition: (index % 2 ? '100%' : '0%') + ' ' + (index > 1 ? '96%' : '4%'),
      }}
    />
  )
}

export function Directory({
  band = allStations,
  selected,
  onSelect,
  position = selected,
  active = true,
  volume = 60,
}: {
  band?: number[]
  selected: number
  onSelect: (index: number) => void
  position?: number
  active?: boolean
  volume?: number
}) {
  const last = useRef<number | null>(null)
  useEffect(() => {
    if (active && last.current !== null && selected !== last.current) playCue('scribble', volume)
    last.current = active ? selected : null
  }, [active, selected, volume])
  const tracking = !Number.isInteger(position)

  const fibers = useId()
  return (
    <div
      className="relative isolate size-full overflow-hidden bg-linear-to-br from-(--meridian-key-light) via-(--lounge-case-light-stop-4) to-(--hardware-ivory)
      text-(--hardware-tape-lettering) px-[3cqw] py-[1.6cqw] [font-family:'Bradley_Hand','Chalkboard_SE','Segoe_Print',cursive] text-[5cqw] leading-none font-bold
      shadow-[inset_0_0_3cqw_var(--lounge-case-light-stop-6),0_1cqw_2cqw_var(--hardware-shade-136)]"
    >
      <svg aria-hidden="true" className="absolute inset-0 size-full pointer-events-none mix-blend-multiply opacity-30">
        <PaperFibers id={fibers} />
        <rect width="100%" height="100%" filter={`url(#${fibers})`} />
      </svg>
      <div className="relative grid h-[10cqw] place-items-center border-b border-(--hardware-tape-lettering)/30">
        <DirectoryTitle active={active} volume={volume} />
      </div>
      {band.map((station, i) => {
        const { name, genre } = stations[station]
        const current = selected === i
        const travel = Math.max(0, 1 - Math.abs(distance(i - position, band.length)) * 1.8)
        const circle = Math.min(1, travel * 1.65)
        const marker = Math.max(0, (travel - 0.35) / 0.65)
        return (
          <div key={name} className="relative grid h-[11.65cqw] border-b border-(--hardware-tape-lettering)/30">
            <Button
              size="row"
              aria-current={selected === i}
              onClick={() => onSelect(i)}
              className="grid justify-stretch border-0 rounded-none bg-transparent text-inherit items-center cursor-pointer text-left"
            >
              <span className="flex h-full items-center gap-[2cqw]">
                <span className="relative grid place-items-center w-[10cqw] h-full border-r border-(--hardware-red-shadow)/45">
                  <span className="-rotate-6 text-[4.4cqw]">0{station + 1}</span>
                  <svg
                    aria-hidden="true"
                    className="absolute w-[9.4cqw] -rotate-12 text-(--hardware-red-shadow)"
                    viewBox="0 0 44 36"
                  >
                    <path
                      d="M34 6C21-2 0 10 3 23S39 37 41 18C42 3 20 1 9 10"
                      fill="none"
                      stroke="currentColor"
                      pathLength="1"
                      strokeDasharray="1 1.1"
                      strokeDashoffset={1.04 * (1 - circle)}
                      className={
                        tracking
                          ? ''
                          : current
                            ? 'motion-safe:transition-[stroke-dashoffset] duration-150 ease-out'
                            : 'motion-safe:transition-[stroke-dashoffset] duration-75'
                      }
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                <span
                  className="relative size-[9.6cqw] border-[.5cqw] border-(--meridian-key-light) shadow-[.15cqw_.35cqw_.55cqw_var(--hardware-shade-102)]"
                  style={{ transform: `rotate(${[-4, 3, -2, 4, -3][i]}deg)` }}
                >
                  <Artwork index={station} />
                  <span
                    aria-hidden="true"
                    className="absolute -top-[1cqw] left-[21%] h-[2cqw] w-[60%] -rotate-6 bg-(--lounge-case-light-stop-4)/65"
                  />
                </span>
                <span
                  className="ml-[.6cqw] whitespace-nowrap"
                  style={{
                    transform: `rotate(${[-1.6, 0.7, -1, -2, 1][i]}deg)`,
                  }}
                >
                  <span className="relative isolate inline-block text-[4.9cqw]">
                    <svg
                      aria-hidden="true"
                      className="absolute -z-10 -left-[5%] top-[10%] h-full w-[110%] text-(--hardware-lamp-core) opacity-55"
                      viewBox="0 0 160 22"
                      preserveAspectRatio="none"
                    >
                      <path
                        style={{
                          clipPath: `polygon(0 0, ${marker * 104}% 0, ${marker * 104 - 4}% 100%, 0 100%)`,
                        }}
                        className={
                          tracking
                            ? ''
                            : current
                              ? 'motion-safe:transition-[clip-path] duration-150 delay-75 ease-out'
                              : 'motion-safe:transition-[clip-path] duration-75'
                        }
                        fill="currentColor"
                        d="M3 5L158 1L155 5L160 6L157 17L83 18L4 21L6 17L0 18Z"
                      />
                    </svg>
                    {name}
                  </span>
                  <small className="block mt-[.6cqw] text-[3.45cqw] text-(--hardware-tape-lettering)/75">{genre}</small>
                </span>
              </span>
            </Button>
          </div>
        )
      })}
    </div>
  )
}

export function SongTitle({ title, artist }: { title: string; artist: string }) {
  const line = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const text = line.current
    if (!text || !text.parentElement) return
    const viewport = text.parentElement
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let animation: Animation | undefined
    function measure() {
      if (animation) animation.cancel()
      if (!text) return
      const scroll = !motion.matches && text.offsetWidth > viewport.clientWidth
      text.classList.toggle('scrolling', scroll)
      if (!scroll) return
      const travel = text.offsetWidth / viewport.clientWidth
      animation = text.animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(-100%)' }],
        { duration: 6000 * travel, iterations: Infinity },
      )
    }
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    observer.observe(text)
    motion.addEventListener('change', measure)
    return () => {
      if (animation) animation.cancel()
      observer.disconnect()
      motion.removeEventListener('change', measure)
    }
  }, [])
  const label = <>{title} <span className="font-medium opacity-75">· {artist}</span></>
  return (
    <span className="relative min-w-0 flex-1 overflow-hidden whitespace-nowrap motion-reduce:overflow-x-auto after:pointer-events-none after:absolute after:inset-0 after:shadow-[inset_-1.7cqw_0_1.4cqw_-1cqw_var(--screen-bezel),inset_1.7cqw_0_1.4cqw_-1cqw_var(--screen-bezel)]" title={title + ' · ' + artist}>
      <span ref={line} className="relative inline-block w-max pl-[1cqw] pr-[6cqw] motion-reduce:pr-0">
        {label}
        <span aria-hidden="true" className="absolute left-full top-0 hidden [padding-left:inherit] in-[.scrolling]:block">{label}</span>
      </span>
    </span>
  )
}

type ScreenProps = {
  position: number
  band?: number[]
  selected: number
  menuPosition: number
  volume: number
  song: (typeof stations)[number]['songs'][number]
  status: Status
  progress: number
  progressRef: Ref<HTMLSpanElement>
  notice: string
  menu: boolean
  onSelect: (i: number) => void
  onTurn: (delta: number) => void
  onRelease: () => void
}
export function Screen({
  band = allStations,
  position,
  selected,
  menuPosition,
  volume,
  song,
  status,
  progress,
  progressRef,
  notice,
  menu,
  onSelect,
  onTurn,
  onRelease,
}: ScreenProps) {
  const spoken = song.file.startsWith('studio/')
  const drag = useRef<{ id: number; x: number; width: number } | null>(null)
  function end(e: PointerEvent) {
    if (drag.current && drag.current.id === e.pointerId) {
      drag.current = null
      onRelease()
    }
  }
  return (
    <div
      className="relative isolate aspect-[376/364] rounded-[7cqw] border-[.85cqw] border-(--screen-bezel)
      bg-[linear-gradient(130deg,var(--hardware-steel-shade),var(--hardware-steel-recess)_38%,var(--hardware-steel-face)_73%,var(--hardware-graphite-recess))]
      shadow-[0_-.6cqw_.25cqw_var(--hardware-brass-recess),0_.55cqw_.25cqw_var(--hardware-brass-glint),0_0_0_.55cqw_var(--hardware-brass-falloff),inset_0_.4cqw_.25cqw_var(--hardware-steel-glint),inset_0_-1cqw_1cqw_var(--screen-bezel)]"
    >
      <SurfaceGrain />
      <div
        aria-hidden="true"
        className="absolute inset-[1.1%] rounded-[5.6cqw] border border-(--hardware-shade-136) shadow-[0_1px_var(--hardware-glint-85)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-[3.6%] rounded-[5cqw] bg-(--screen-bezel)
        [clip-path:polygon(7%_0,93%_0,100%_8%,100%_92%,93%_100%,7%_100%,0_92%,0_8%)]"
      />
      <div
        className="absolute inset-[4.5%] overflow-hidden rounded-[5cqw] bg-(--screen-bezel) text-(--meridian-key-light)
      [clip-path:polygon(7%_0,93%_0,100%_8%,100%_92%,93%_100%,7%_100%,0_92%,0_8%)]"
      >
        <div
          className="relative h-[90%] cursor-grab touch-pan-y overflow-hidden [perspective:110cqw]"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button) return
            prepareTicks()
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = {
              id: e.pointerId,
              x: e.clientX,
              width: e.currentTarget.getBoundingClientRect().width,
            }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d || e.pointerId !== d.id) return
            onTurn((d.x - e.clientX) / d.width)
            d.x = e.clientX
          }}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
        >
          {band.map((station, i) => {
            const { name } = stations[station]
            const offset = distance(i - position, band.length)
            return (
              <div
                key={name}
                className="absolute inset-0"
                style={{
                  visibility: Math.abs(offset) >= 1 ? 'hidden' : 'visible',
                  transformOrigin: offset < 0 ? 'right center' : 'left center',
                  transform: `translateX(${offset * 100}%) rotateY(${-offset * 22}deg)`,
                }}
              >
                <StationWindow index={station} />
                <div
                  aria-hidden={i !== wrap(Math.round(position), band.length)}
                  className="pointer-events-none absolute top-[6%] left-[6%] flex items-center gap-[1.5cqw] rounded-sm bg-(--screen-bezel) px-[2cqw] py-[1cqw] text-[2.8cqw] font-bold uppercase tracking-wider"
                >
                  <span className="text-(--hardware-brass-light)">0{station + 1}</span>
                  {name}
                </div>
              </div>
            )
          })}
        </div>
        <div
          className="flex h-[10%] items-center gap-[1.5cqw] px-[5cqw] shadow-[inset_0_.7cqw_1cqw_var(--hardware-shade-153)] text-[4cqw] leading-none font-bold"
          aria-live="polite"
        >
          <span role="img" aria-label={status} className="grid w-[3.4cqw] shrink-0 place-items-center">
            {status === 'playing' ? (
              <span className="size-[2.1cqw] rounded-circle bg-(--hardware-red-stripe)" />
            ) : status === 'loading' ? (
              <svg aria-hidden="true" viewBox="0 0 24 24" className="w-full motion-safe:animate-spin">
                <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeDasharray="46 17" />
              </svg>
            ) : status === 'error' ? '!' : '▶'}
          </span>
          {spoken ? <span className="flex-1" /> : <SongTitle key={song.file} title={song.title} artist={song.artist} />}
          <span className="w-[32%] shrink-0 rounded-full h-[1.8cqw] bg-(--hardware-steel-face) overflow-hidden">
            <span ref={progressRef} className="block h-full bg-(--hardware-ivory)" style={{ width: progress * 100 + '%' }} />
          </span>
        </div>
        {notice && (
          <div
            role="status"
            className="pointer-events-none absolute bottom-[14%] left-1/2 -translate-x-1/2 w-max max-w-[88%] text-center rounded-md bg-(--screen-bezel) px-[3cqw] py-[1cqw] text-[3.4cqw]"
          >
            {notice}
          </div>
        )}
        <div
          inert={!menu}
          className={`absolute inset-0 motion-safe:transition-transform duration-200 ease-out ${menu ? '' : '-translate-y-full'}`}
        >
          <Directory band={band} selected={selected} onSelect={onSelect} position={menuPosition} active={menu} volume={volume} />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit]
          bg-[linear-gradient(133deg,var(--hardware-glint-64),var(--hardware-glint-16)_23%,transparent_47%)]
          shadow-[inset_0_1.2cqw_1.6cqw_var(--hardware-shade-153),inset_0_0_.6cqw_var(--hardware-shade-136),inset_0_-.35cqw_var(--hardware-glint-85)]"
        />
      </div>
      {[-12, 18, 7, -20].map((rotation, i) => (
        <div
          key={rotation}
          className={`absolute grid place-items-center size-[5.7cqw] rounded-circle bg-(--screen-bezel) shadow-[0_1px_1px_var(--hardware-glint-128),0_-1px_1px_var(--hardware-ink)] ${i % 2 ? 'right-[1.7%]' : 'left-[1.7%]'} ${i < 2 ? 'top-[1.7%]' : 'bottom-[1.7%]'}`}
        >
          <Screw rotation={rotation} />
        </div>
      ))}
    </div>
  )
}
