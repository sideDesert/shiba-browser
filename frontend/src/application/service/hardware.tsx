import { Gradient } from '../../shared/gradient'
import { metal } from './service-classes'
import { Screw } from '../../features/desktop/screw'
import { FanArc } from './fan-arc'
import { memo, useId, useLayoutEffect, useRef, useState } from 'react'
import { observeSize } from '../../lib/observe-size'
import { useAnalogButtonSound } from '../../components/ui/analog-button'
import { Button } from '../../components/ui/button'
import { Cable } from './instruments'

export function Fastener({ angle }: { angle: number }) {
  return (
    <i aria-hidden="true" className="fastener grid place-items-center w-[1.38cqw] aspect-square rounded-(--radius-circle)" data-head="phillips">
      <b style={{ transform: `rotate(${angle}deg)` }} />
    </i>
  )
}

export const CoolingFan = memo(function CoolingFan({ spinning }: { spinning: boolean }) {
  const id = useId()
  return (
    <div className="cooler top-[3%] right-[1.8%] w-[min(11.65cqw,21cqh)] aspect-square rounded-[9%]" aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <defs>
          <clipPath id={id + '-intake'}>
            <circle cx="60" cy="60" r="53.5" />
          </clipPath>
        </defs>
        <circle cx="60" cy="60" r="55" fill="var(--dark)" stroke="var(--ink)" strokeWidth="2" />
        {spinning && (
          <g clipPath={`url(#${id}-intake)`}>
            <FanArc />
          </g>
        )}
      </svg>
      <svg viewBox="0 0 120 120" className="absolute inset-0 motion-safe:data-[spinning=true]:[animation:fan_860ms_linear_infinite]" data-spinning={spinning}>
        <defs>
          <Gradient id={id} gradientUnits="userSpaceOnUse" cx="93" cy="41" r="53" radial stops={[
            [.5, 'var(--dark)'], [.58, 'var(--ink)'], [.72, 'var(--steel)'],
            [.84, 'color-mix(in srgb, var(--edge) 62%, var(--steel))'], [.94, 'var(--steel)'], [1, 'var(--ink)'],
          ]} />
        </defs>
        {Array.from({ length: 7 }, (_, i) => (
          <g key={i} transform={`rotate(${(i * 360) / 7} 60 60)`}>
            <path d="M54 48Q33 29 47 11Q62 4 82 14Q62 21 65 47Z" fill={`url(#${id})`} />
            <path
              d="M54 48Q33 29 47 11Q62 4 82 14Q62 5.5 47.6 11.6Q34 29 54 48"
              fill="var(--rim)"
              opacity=".48"
            />
          </g>
        ))}
      </svg>
      <svg viewBox="0 0 120 120" className="absolute inset-0">
        <defs>
          <Gradient id={`${id}-shade`} fx=".32" fy=".22" radial stops={[[0, 'var(--dark)', 0], [.8, 'var(--dark)', .46], [1, 'var(--dark)', .95]]} />
        </defs>
        <circle cx="60" cy="60" r="53.5" fill={`url(#${id}-shade)`} />
        <g className="grille" fill="none" strokeLinecap="round">
          <defs>
            <path id={id + '-brace'} d="M8.4 8.4C20.8 16.4 13.5 20.3 25.4 29.4L42.4 42.4" />
            <g id={id + '-supports'}>
              {[0, 90, 180, 270].map(angle => (
                <use key={angle} href={`#${id}-brace`} transform={`rotate(${angle} 60 60)`} />
              ))}
            </g>
            <g id={id + '-rings'}>
              {[25, 39, 51].map(r => <circle key={r} cx="60" cy="60" r={r} />)}
            </g>
            <Gradient id={id + '-glint'} x2=".26" y2="1" stops={[[0, 'var(--edge)'], [.36, 'var(--fan-edge)'], [.74, 'var(--fan-face)'], [1, 'var(--fan-edge)']]} />
          </defs>
          {['supports', 'rings'].map(part => {
            const wire = `#${id}-${part}`
            const width = part === 'supports' ? 2.6 : 1.85
            return <g key={part}>
              <use href={wire} stroke="var(--dark)" strokeWidth={width + .65} y=".5" />
              <use href={wire} stroke="var(--fan-face)" strokeWidth={width} />
              {part === 'supports' ? (
                <g stroke={`url(#${id}-glint)`}>
                  <use href={wire} strokeWidth="2.1" y="-.22" opacity=".25" />
                  <use href={wire} strokeWidth="1.45" y="-.43" opacity=".34" />
                  <use href={wire} strokeWidth=".75" y="-.52" opacity=".35" />
                </g>
              ) : (
                <use href={wire} stroke={`url(#${id}-glint)`} strokeWidth={width * .29} x="-.2" y={-width * .24} />
              )}
            </g>
          })}
        </g>
      </svg>
      <strong />
      {[12, 47, 76, 31].map((a) => (
        <Fastener key={a} angle={a} />
      ))}
    </div>
  )
})

const voltage = 35

export function Capacitor({ rotation }: { rotation: number }) {
  const id = useId()
  return (
    <div className="capacitor relative rounded-[19%/9%]">
      <svg className="can-print absolute top-[17%] w-full [font:500_20px_var(--font-sans)] tracking-[.045em] opacity-62 normal-case" viewBox="0 0 100 50" aria-label={`${voltage}V 4700µF`}>
        <Gradient id={id+'-ink'} gradientUnits="userSpaceOnUse" x1="-50" x2="50" stops={[
          [0, 'var(--rim)'], [.32, 'var(--hardware-ivory)'], [.7, 'var(--hardware-ivory)', .86],
          [1, 'var(--rim)'],
        ]} />
        <g fill={`url(#${id}-ink)`} textAnchor="middle" transform="translate(50 0) scale(.8 1)">
          <text y="20">{voltage}V</text>
          <text y="43">4700µF</text>
        </g>
      </svg>
      <div className="absolute [inset:57%_-6%_20%] flex items-center pl-[5%]">
        <svg className="absolute inset-0 size-full [filter:drop-shadow(0_.23cqw_.17cqw_var(--dark))]" viewBox="0 0 112 44" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <Gradient id={id+'-strap'} stops={[
              [0, 'var(--ink)'], [.08, 'var(--steel)'], [.21, 'var(--edge)'], [.37, 'var(--rim)'],
              [.57, 'var(--steel)'], [.86, 'var(--ink)'], [1, 'var(--steel)'],
            ]} />
            <Gradient id={id+'-edge'} vertical stops={[
              [0, 'var(--shell)', .46], [.09, 'var(--shine)', .04], [.85, 'var(--dark)', .12], [1, 'var(--dark)', .8],
            ]} />
            <path id={id+'-band'} d="M1 10 C1 0 111 0 111 10 V34 C111 44 1 44 1 34Z" />
          </defs>
          <use href={'#'+id+'-band'} fill={`url(#${id}-strap)`} />
          <use href={'#'+id+'-band'} fill={`url(#${id}-edge)`} />
        </svg>
        <Screw rotation={rotation} />
      </div>
    </div>
  )
}

export function CopperWinding({ turns = 15 }: { turns?: number }) {
  return (
    <div className="copper-winding relative flex m-[4%_0] px-[5%] rounded-[9%/22%] [box-shadow:0_.4cqw_.8cqw_var(--dark)]" aria-hidden="true">
      {Array.from({ length: turns }, (_, turn) => <i key={turn} />)}
    </div>
  )
}

export const Capacitors = memo(function Capacitors() {
  return (
    <div className="capacitors [inset:14%_auto_18%_2%] w-[7.1%] grid gap-[1.6cqh] grid-rows-[1fr_1fr_0.84fr]">
      <Capacitor rotation={20} />
      <Capacitor rotation={75} />
      <CopperWinding />
    </div>
  )
})

export const WireBank = memo(function WireBank({ index }: { index: number }) {
  const socketId = useId()
  const cable = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(1000)

  useLayoutEffect(() => {
    const wire = cable.current!
    const socket = wire.parentElement!
    const resize = () => {
      const diameter = socket.clientWidth
      if (diameter) setWidth(Math.max(1000, (wire.clientWidth * 34) / diameter))
    }
    return observeSize(resize, wire, socket)
  }, [])

  return (
    <div className={`jacks flex justify-evenly p-[1.1cqh_2.1cqw] text-center text-[length:var(--type-scale-75)] rig-compact:text-[length:var(--type-scale-63)] rig-compact:pt-[1.8cqh] ${metal}`}>
      {['CPU', 'ROM', 'I-O', 'ECU'].map((name, i) => (
        <div key={name} data-lit={index === i}>
          <span>
            J{i + 1}/{name}
          </span>
          <i>
            <Cable socketId={socketId} ref={i === 0 ? cable : undefined} width={width} slot={i} active={index === i} />
          </i>
        </div>
      ))}
    </div>
  )
})

export function ReturnSwitch({ active, onReturn }: { active: boolean; onReturn: () => void }) {
  const sounds = useAnalogButtonSound()
  return (
    <div className={`return-housing [inset:60%_2%_10%_87%] grid place-items-center rig-compact:[inset:77%_3%_4%_82%] ${metal}`}>
      <div className="return-socket z-1 w-[min(94%,24cqh)] aspect-square rounded-(--radius-circle) @container relative rig-compact:w-[min(94%,15cqh)]">
        <Button {...sounds} size="instrument" inert={!active} aria-label="Return to desktop" onClick={onReturn}>
          <span>RETURN</span>
        </Button>
      </div>
    </div>
  )
}
