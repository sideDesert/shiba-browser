import { useDialWheel } from './settings-keys'
import { metal, rig, tubeFrame } from './service-classes'
import { ResonantStone } from './resonant-stone'
import { type CSSProperties, type PointerEvent, useId, useRef, useState } from 'react'
import { ServiceKey } from './selection-label'
import { Input } from '../../components/ui/input'
import { Backplane, nameplate } from './rig-parts'
import navigation from './settings-navigation.json'
import { SettingsScreen } from './settings-screen'
import type { useSettings } from './use-settings'
import still from './living-quartz.webp'
import { Meter } from './instruments'
import { Capacitors, CoolingFan, Fastener, ReturnSwitch, WireBank } from './hardware'

export function preloadPanel() {
  const image = new Image()
  image.src = still
  void image.decode().catch(() => {})
}

const sections = navigation.tabs.map(tab => tab.label)
type DialDrag = { id: number; x: number; y: number; start: number; step: number; moved: boolean }

function RotarySelector({ active, index, select }: { active: boolean; index: number; select: (position: number) => void }) {
  const knob = useRef<HTMLInputElement>(null)
  const drag = useRef<DialDrag | null>(null)
  const [preview, setPreview] = useState<number | null>(null)
  function position(event: PointerEvent, origin: DialDrag) {
    const dx = event.clientX - origin.x
    const dy = event.clientY - origin.y
    if (Math.hypot(dx, dy) > 4) origin.moved = true
    return Math.max(0, Math.min(sections.length - 1, origin.start + (dx - dy) / origin.step))
  }
  function cancelDrag(event: PointerEvent) {
    if (!drag.current || drag.current.id !== event.pointerId) return
    drag.current = null
    setPreview(null)
  }
  const onWheel = useDialWheel(index, select)
  return (
    <div className={`selector flex items-center justify-evenly rig-compact:[grid-area:1/2/3/3] rig-compact:flex-col ${metal}`}>
      <div className="rotary relative w-[min(15cqw,27cqh)] aspect-square rig-compact:w-[min(30cqw,20cqh)]">
        {sections.map((section, i) => (
          <div key={section} className="detent absolute [inset:0_40%_38%] origin-bottom text-center" style={{ '--detent-angle': `${i * 32 - 48}deg` } as CSSProperties}>
            <ServiceKey inert={!active} aria-label={`Dial 0${i + 1} ${section}`} onClick={() => select(i)}>
              <span>0{i + 1}</span>
            </ServiceKey>
          </div>
        ))}
        <div
          inert={!active}
          className="rig-wheel absolute [inset:26%_14%_2%] cursor-grab rounded-(--radius-circle) touch-none"
          onWheel={onWheel}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return
            if (knob.current) knob.current.focus({ preventScroll: true })
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = {
              id: event.pointerId, x: event.clientX, y: event.clientY, start: index,
              step: event.currentTarget.getBoundingClientRect().width / (sections.length - 1), moved: false,
            }
          }}
          onPointerMove={(event) => {
            const origin = drag.current
            if (origin && origin.id === event.pointerId) setPreview(position(event, origin))
          }}
          onPointerUp={(event) => {
            const origin = drag.current
            if (!origin || origin.id !== event.pointerId) return
            const next = position(event, origin)
            cancelDrag(event)
            select(origin.moved ? Math.round(next) : (index + 1) % sections.length)
          }}
          onPointerCancel={cancelDrag}
          onLostPointerCapture={cancelDrag}
        >
          <Input
            kind="range"
            ref={knob}
            className="sr-only"
            aria-label="Settings dial"
            min={1}
            max={sections.length}
            aria-valuetext={sections[index]}
            value={index + 1}
            onChange={(event) => select(event.target.valueAsNumber - 1)}
          />
          <div className="knurl absolute inset-0 isolate" data-dragging={preview !== null || undefined} style={{ '--dial-angle': `${(preview ?? index) * 32 - 48}deg` } as CSSProperties}>
            <i />
          </div>
        </div>
      </div>
      <div className="text-[length:var(--type-scale-66)] p-(--space-em-50) bg-ink [border:1px_solid_var(--rim)] leading-[1.8] rig-compact:grid rig-compact:grid-cols-[1fr_1fr] rig-compact:gap-[0_var(--space-em-100)] rig-compact:text-[length:var(--type-scale-76)]">
        <h3 className="text-center [border-bottom:1px_solid_var(--rim)] rig-compact:hidden">Select</h3>
        {sections.map((section, i) => (
          <div key={section}>
            0{i + 1} {section}
          </div>
        ))}
      </div>
    </div>
  )
}

const wiring = <>
  <div className="harness [&_.fastener]:[margin:0.45cqw_auto] [inset:67%_0_0] pointer-events-none" aria-hidden="true">
    {[18, 39, 55].map((x) => (
      <i key={x} className="absolute top-[35%] h-[49%] w-[2.3%] [box-shadow:var(--depth)] [background:var(--rail)] rig-compact:hidden" style={{ left: x + '%' }}>
        <Fastener angle={x} />
      </i>
    ))}
  </div>
  <div className={`relay [inset:83%_15%_5%_65%] flex items-center justify-evenly text-(--rim) text-[length:var(--type-scale-80)] rig-compact:hidden ${metal}`}>
    <i className="aspect-square rounded-(--radius-circle) w-[2.2cqw] [background:var(--shine)]
      [box-shadow:inset_0_0_1cqw_var(--amber),0_0_0.65cqw_var(--amber),0_0_2cqw_var(--screen-phosphor)]" /> 電源　/　SYSTEM
  </div>
</>

export function Rig({ active, powered, moving, onReturn, state }: {
  active: boolean
  powered: boolean
  moving: boolean
  onReturn: () => void
  state: ReturnType<typeof useSettings>
}) {
  const grain = useId()
  const { index, select, settings } = state
  return (
    <div className={rig}>
      <Backplane active />
      <CoolingFan spinning={active} />
      <ResonantStone active={active} powered={powered} paused={moving || !active} />
      <Capacitors />
      <div className={tubeFrame} style={settings.hardware}
        data-finish={settings.value('chassis finish')} data-colour={settings.value('display colour')}>
        <SettingsScreen state={state} inert={!active} />
      </div>
      {nameplate}
      <aside className="[&>*]:relative [inset:10%_14%_27%_60%] grid grid-rows-[34%_47%_19%] rig-compact:[inset:59%_19%_11%_5%] rig-compact:[grid-template:64%_36%/46%_54%]">
        <Meter index={index} />
        <RotarySelector active={active} index={index} select={select} />
        <WireBank index={index} />
      </aside>
      {wiring}
      <ReturnSwitch active={active} onReturn={onReturn} />
      <svg className="patina [content:''] absolute inset-0 pointer-events-none opacity-30 mix-blend-overlay" aria-hidden="true" width="100%" height="100%">
        <filter id={grain}>
          <feTurbulence baseFrequency=".71" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#${grain})`} />
      </svg>
    </div>
  )
}
