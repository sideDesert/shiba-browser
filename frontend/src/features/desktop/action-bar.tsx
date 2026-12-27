import { submitLogout } from './logout'
import { ActionToast, useActionToast } from './action-toast'
import { CountBadge } from '../../components/ui/count-badge'
import { memo, useEffect, useId, useReducer, useState } from 'react'
import { ExtendedGlyphScreen } from './extended-glyph-screen'
import { SignalReceiver, stations } from './signal-receiver'
import type { DisplayNotice, NoticeActions, NoticePanel } from './use-notifications'
import { LiveNotificationDrawer, NotificationDrawer } from './notification-drawer'
import { HardwareVolume } from '../../shared/audio/use-sound'
import { PowerIcon } from '@solar-icons/react/linear'
import { AnalogButton } from '../../components/ui/analog-button'
import { ActionBarFrame } from './action-bar-frame'
import { Button } from '../../components/ui/button'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { GlyphMarquee, GlyphText } from '../../components/ui/glyph-text'
import { ClockTime } from './clock-time'
import { FactoryMark } from './factory-mark'
import { Weather, type WeatherCondition } from './weather'
import { OsTooltip, OsTooltipRail } from '../../components/ui/os-tooltip'
import { NotificationButton, WifiButton } from './signal-buttons'
import { AnalogSlider } from '../../components/ui/analog-slider'

export type DisplayStatus = { text: string; action?: { label: string; open: () => void } }
export type Notifications = {
  notices?: DisplayNotice[] | NoticePanel
  notificationCount?: number
  noticeActions?: NoticeActions
  openLounge?: string
}
type Panel = 'wifi' | 'notifications' | 'power'

export const Readout = memo(function Readout({ title, text, format, condition }: {
  title: string
  text?: string
  format: 12 | 24
  condition?: WeatherCondition
}) {
  return (
    <GlyphMarquee onlyOverflow>
      <span className="digital-display flex items-center justify-between gap-[calc(12_*_var(--pitch))] leading-none">
        <GlyphText>{title}</GlyphText>
        {text && <GlyphText>{text}</GlyphText>}
        <ClockTime format={format} />
        {condition && <Weather condition={condition} />}
        <FactoryMark />
      </span>
    </GlyphMarquee>
  )
})

export function ActionBar({ title, status, preparedLounge, value, volume, onVolumeChange, powered: on, onPowerChange, onLogout,
  onRegionChange, notices = [], notificationCount, noticeActions, openLounge }: Notifications & {
  title: string
  status?: DisplayStatus
  preparedLounge?: DisplayStatus
  value: (field: string) => string
  volume: number
  onVolumeChange: (volume: number) => void
  onLogout?: () => void | Promise<void>
  onRegionChange?: (region: number) => void
  powered: boolean
  onPowerChange: (on: boolean) => void
}) {
  function changePower(next: boolean) {
    close()
    onPowerChange(next)
  }
  const indicators = value('visible indicators')
  const [drawer, setDrawer] = useState<{ phase: 'open' | 'closed'; panel: Panel }>({
    phase: 'closed', panel: 'notifications',
  })
  const toggle = (panel: Panel, open: boolean) => setDrawer({ panel, phase: open ? 'open' : 'closed' })
  const close = () => setDrawer(current => current.phase === 'open' ? { ...current, phase: 'closed' } : current)
  useEffect(() => { if (openLounge) close() }, [openLounge])
  const { current, waiting, fullscreen, dismiss } = useActionToast()
  const toast = on && (drawer.phase === 'closed' || fullscreen) ? current : undefined
  const panel = toast && !fullscreen ? 'toast' : drawer.panel
  const open = drawer.phase === 'open' || panel === 'toast'
  const closePanel = panel === 'toast' ? dismiss : close
  const message = toast && <ActionToast key={toast.key} item={toast} waiting={waiting} onDismiss={dismiss} fullscreen={fullscreen} />
  const active = on && open ? panel : undefined
  const id = useId()
  function trigger(panel: Panel) {
    const pressed = active === panel
    return { pressed, 'aria-expanded': pressed, 'aria-controls': id, onPressedChange: (next: boolean) => toggle(panel, next) }
  }
  const [{ selected, unlocked }, tune] = useReducer(
    (state: { selected?: number; unlocked: boolean }, selected: number) =>
      ({ selected, unlocked: state.unlocked || stations[selected].name === 'Western Array' }),
    { unlocked: false },
  )
  const station = selected === undefined ? undefined : stations[selected]
  const condition = !station || (station.name === 'Unknown' && !unlocked) ? 'Second sunset' : station.weather
  function screen(title: string, status?: DisplayStatus) {
    const content = <Readout title={title} text={status && status.text}
      format={value('clock format') === '24 hour' ? 24 : 12}
      condition={value('weather') === 'On' ? condition : undefined} />
    return <GlyphScreen size="compact" density="fine">
      {status && status.action ? (
        <Button type="button" size="row" className={`
          digital-status grid min-w-0 border-0 bg-transparent text-inherit cursor-pointer
          focus-visible:[outline:1px_solid_currentColor] focus-visible:[outline-offset:var(--space-4)]
        `}
          aria-label={status.action.label} aria-haspopup="dialog" onClick={status.action.open}>
          {content}
        </Button>
      ) : content}
    </GlyphScreen>
  }
  const display = <div className="relative min-w-0">
    <div key={preparedLounge || title === 'Lounge' ? 'lounge' : 'current'} inert={!!preparedLounge} aria-hidden={preparedLounge ? true : undefined}
      className={preparedLounge ? 'opacity-0 [&_.screen-pass]:[animation-play-state:paused]!' : undefined}>
      {preparedLounge ? screen('Lounge', preparedLounge) : screen(title, status)}
    </div>
    {preparedLounge && <div key="current" className="absolute inset-0">{screen(title, status)}</div>}
  </div>
  return <HardwareVolume.Provider value={volume}>
    <OsTooltipRail><div className="action-bar-base w-full min-h-[44px] rounded-b-md" onKeyDown={event => {
      if (event.key !== 'Escape' || !active) return
      event.stopPropagation()
      const key = event.currentTarget.querySelector<HTMLElement>('[aria-expanded="true"]')
      if (key) key.focus()
      closePanel()
    }}>
      <ActionBarFrame on={on} display={display}>
        <div className="action-controls flex items-center gap-(--space-12) max-[336.01px]:gap-(--space-6)" inert={!on}>
          {indicators !== 'Signal' && indicators !== 'None' && <div className="relative"><OsTooltip label="Notifications" disabled={active === 'notifications'}>
            <NotificationButton {...trigger('notifications')} />
          </OsTooltip>
            {on && <CountBadge count={notificationCount ?? 0} className="pointer-events-none absolute right-0 top-0 z-10" />}
          </div>}
          <OsTooltip label="Volume" value={volume + '%'}>
            <AnalogSlider label="Volume" value={volume} onChange={onVolumeChange} />
          </OsTooltip>
          {indicators !== 'None' && <OsTooltip label="Wi-Fi" disabled={active === 'wifi'}>
            <WifiButton {...trigger('wifi')} />
          </OsTooltip>}
        </div>
        <OsTooltip label={on && onLogout ? 'Power and log out' : 'Power'} disabled={!on || active === 'power'}>
          <AnalogButton label="Power" light="amber" pressed={on}
            aria-expanded={on && onLogout ? active === 'power' : undefined}
            aria-controls={on && onLogout ? id : undefined}
            onPressedChange={next => on && onLogout ? toggle('power', active !== 'power') : changePower(next)}>
            <PowerIcon size={21} />
          </AnalogButton>
        </OsTooltip>
      </ActionBarFrame>
      {fullscreen && message}
      {on && <ExtendedGlyphScreen id={id} open={open} compact={panel === 'toast' || panel === 'power'} light={panel === 'wifi' ? 'blue' : 'amber'}
        onPullStart={() => {
          if (panel !== 'notifications') toggle('notifications', false)
        }}
        onOpenChange={next => next ? toggle('notifications', true) : closePanel()}
        label={panel === 'power' ? 'Power options' : panel === 'wifi' ? 'Signal receiver' : panel === 'toast' ? 'Toast' : 'Notifications'}>
        {panel === 'power' && onLogout && <div className="flex flex-wrap justify-evenly">
          <form method="post" action="/auth/logout" onSubmit={event => submitLogout(event, onLogout)}>
            <Button type="submit" size="display" aria-label="Log out"><GlyphText>LOG OUT</GlyphText></Button>
          </form>
          <Button size="display" aria-label="Power off" onClick={() => changePower(false)}><GlyphText>POWER OFF</GlyphText></Button>
          <Button size="display" aria-label="Cancel" onClick={close}><GlyphText>CANCEL</GlyphText></Button>
        </div>}
        {panel === 'toast' && message}
        {panel === 'wifi' && <SignalReceiver active={open} selected={selected ?? 0} unlocked={unlocked} onTune={index => {
          tune(index)
          if (onRegionChange && (stations[index].name !== 'Unknown' || unlocked)) onRegionChange(index)
        }} />}
        <div hidden={panel !== 'notifications'} className="h-full">
          {Array.isArray(notices) ? <NotificationDrawer items={notices} actions={noticeActions} />
            : <LiveNotificationDrawer panel={notices} open={active === 'notifications'} actions={noticeActions} />}
        </div>
      </ExtendedGlyphScreen>}
    </div></OsTooltipRail>
  </HardwareVolume.Provider>
}
