import { metalFrame } from './service-classes'
import { memo, useId } from 'react'
import { BrandMark } from '../../features/desktop/brand-mark'

export const Backplane = memo(function Backplane({ active }: { active: boolean }) {
  const id = useId()
  return <>
    <div className="circuits inset-0 grid grid-cols-[repeat(8,1fr)] grid-rows-[repeat(3,1fr)] gap-[0.17cqw] bg-(--dark) [filter:brightness(0.48)]" aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => (
        <div key={i}>
          <small>R{310 + i}</small>
        </div>
      ))}
    </div>
    {[
      ['left-0 w-[30%]', '0 0 300 528', 'M-20 420H1Q19 420 19 402V104Q19 24 97 24H208Q253 24 253 100'],
      ['right-0 w-[25%]', '750 0 250 528', 'M765 -20V86Q765 140 835 140H870Q942 140 942 215V495'],
    ].map(([side, box, path], index) => {
      const cable = id + index
      return <svg key={box} className={`conduits [filter:drop-shadow(0_4px_4px_var(--dark))] top-0 h-[80%] ${side}`}
        viewBox={box} preserveAspectRatio="none" fill="none" aria-hidden="true">
        <defs><path id={cable} d={path} /></defs>
        {['steel', 'brass', 'ink', 'color-red-950', 'edge', 'ink'].map((color, i) => (
          <g key={i} transform={`translate(${i * 6} ${i * 6})`} stroke={`var(--${color})`}>
            <use href={`#${cable}`} stroke="var(--dark)" strokeWidth="7" y=".65" />
            <use href={`#${cable}`} strokeWidth="5.8" opacity=".45" />
            <use href={`#${cable}`} strokeWidth="4.5" x="-.35" y="-.35" />
            <g stroke="var(--shell)">
              <use href={`#${cable}`} strokeWidth="3.3" x="-.65" y="-.65" opacity=".1" />
              <use href={`#${cable}`} strokeWidth="1.8" x="-.9" y="-.9" opacity=".15" />
              <use href={`#${cable}`} strokeWidth=".7" x="-1" y="-1" opacity=".27" />
            </g>
          </g>
        ))}
      </svg>
    })}
    <div className="worklight [inset:1%_31%_auto] h-[6%] grid grid-cols-[7%_1fr_7%] items-center rounded-[0.65cqw] [box-shadow:var(--depth)] px-[0.4cqw]" data-lit={active} aria-hidden="true">
      <i />
      <span />
      <i />
    </div>
  </>
})

export const nameplate = (
  <div className={`serial [inset:72%_42%_19%_12%] flex items-center justify-evenly text-ink text-[length:var(--type-scale-90)] rounded-[0.3cqw] rig-compact:[inset:52%_6%_42%] rig-compact:text-[length:var(--type-scale-80)] ${metalFrame} [box-shadow:var(--depth)]`}>
    <div className="serial-brand @container-size w-[26%] h-full grid place-items-center">
      <BrandMark />
    </div>
    <span>S/N　A2810376</span>
    <small>
      ヒバリ自動車
      <br />
      サービス機材
    </small>
  </div>
)
