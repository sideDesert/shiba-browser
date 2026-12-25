import { MeridianRadio, HibariDial, SidedesertCRT } from './dock-artwork'
import { useWindowStack } from '../features/desktop/windows'
import { MonitorIcon, PlayIcon, CassetteIcon, SettingsIcon, SunsetIcon } from '@solar-icons/react/linear'
import { AppBase } from '../components/ui/app-base'
import { DockBase } from '../features/desktop/dock-base'
import { OsTooltip, OsTooltipRail } from '../components/ui/os-tooltip'

function LoungeTV() {
  return <span className="lounge-tv absolute inset-0 z-1 rounded-[inherit]" aria-hidden="true">
    <span className={`
      lounge-tube absolute [inset:8%_8%_40%] grid place-items-center text-(--hardware-phosphor-recess)
      [&_svg]:fill-current
    `}><PlayIcon size="48%" /></span>
    <span className={`
      lounge-crest absolute bottom-[9%] h-[12%] aspect-square rounded-circle left-[12%]
      bg-(--hardware-tape-lettering) after:absolute after:[inset:20%_28%] after:rounded-[40%]
    `} />
    <svg className={`
      lounge-speaker [filter:drop-shadow(0_.5px_.25px_var(--text-on-artwork))] absolute bottom-[24%] h-[9%] aspect-square rounded-none [box-shadow:none] left-[31%]
      w-[38%] text-[color:color-mix(in_srgb,var(--shadow)_60%,var(--screen-glass))]
    `} viewBox="0 0 52 14" fill="currentColor">
      {Array.from({ length: 7 }, (_, i) => <rect key={i} x={i * 8} width="4" height="14" rx="2" />)}
    </svg>
    <span className={`
      lounge-dial absolute bottom-[9%] h-[12%] aspect-square rounded-circle right-[12%] after:absolute
      after:[inset:8%_44%_50%] after:bg-(--screen-glass) after:origin-bottom
    `} />
  </span>
}

const apps = [
  ['Lounge', <LoungeTV />, MonitorIcon, 'var(--hardware-phosphor-light)'],
  ['Radio', <MeridianRadio />, CassetteIcon, 'var(--hardware-brass-highlight)'],
  ['Settings', <HibariDial />, SettingsIcon, 'var(--hardware-ivory)'],
  ['Sidedesert', <SidedesertCRT />, SunsetIcon, 'var(--signal-blue)'],
] as const

export type DockApp = typeof apps[number][0]
type DockProps = { factory: boolean; stack: ReturnType<typeof useWindowStack<DockApp>> }

export function DesktopDock({ factory, stack }: DockProps) {
  return <footer className="desktop-dock [&>.os-tooltip-host]:grid [&>.os-tooltip-host]:justify-items-center">
    <OsTooltipRail placement="top">
      <DockBase>
        <div className="dock-bays grid grid-cols-4 h-full gap-[4.4%] p-[3%]">
          {apps.map(([label, artwork, Icon, color]) => <div key={label}
            onPointerDown={label === 'Settings' ? () => { void import('./service/rig').catch(() => {}) } : undefined}
            className={`
            dock-bay [&>.os-tooltip-trigger]:place-self-stretch [&>.os-tooltip-trigger]:isolate
            [&>.os-tooltip-trigger]:justify-center grid grid-cols-1 grid-rows-1 place-items-center relative
          `}>
            <OsTooltip label={label}>
              <AppBase size="bay" label={label} running={stack.windows.some(entry => entry.id === label)}
                pressed={stack.active === label} onPressedChange={pressed => pressed ? stack.open(label) : stack.minimize(label)}>
                {factory ? artwork : <Icon color={color} />}
              </AppBase>
            </OsTooltip>
          </div>)}
        </div>
      </DockBase>
    </OsTooltipRail>
  </footer>
}
