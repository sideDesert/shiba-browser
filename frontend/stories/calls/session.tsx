import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { FullScreenIcon, MinimizeIcon, MicrophoneIcon, MicrophoneOffIcon, VideocameraIcon,
  VideocameraOffIcon, VolumeLoudIcon, VolumeCrossIcon, PinIcon, PinOffIcon, CameraIcon,
  EndCallIcon, ClapperboardPlayIcon, StopIcon, MenuDotsIcon } from '@solar-icons/react/linear'
import { AnalogButton } from '../../src/components/ui/analog-button'
import { observeSize } from '../../src/lib/observe-size'
import { Console } from '../../src/application/application'
import { Frame, TheatreLayout } from '../../src/application/lounge/aqua/frame'
import { LiveChat } from '../../src/application/lounge/aqua/live-chat'
import { Key, Panel, RailButton, Rows, Screening, Toolbar, Folder, type Tool } from '../../src/application/lounge/aqua/parts'
import { Sheet, SheetLink, SheetSection } from '../../src/application/lounge/aqua/sheets'
import { aqua } from '../../src/application/lounge/aqua/styles'
import { camera } from '../../src/application/lounge/camera-styles'
import { CallButton } from '../../src/application/lounge/camera-dock'
import { createQueryClient } from '../../src/lib/query'
import { connectPreview, selfId } from '../application-data'
import { BrowserPreview } from '../application-preview'
import { participants } from '../lounge/cameras'
import { Filmstrip } from './filmstrip'
import { Speaker } from '../../src/application/lounge/speaker'
import { SideBySide } from './side-by-side'
import { Mixer, useMix } from './mixer'
import { cinemaLayout, idleCinema, overlayControls, useCinemaControls, useFullscreen, windowedLayout } from './fullscreen'
import type { Layout } from './picker'

type Phase = 'chat' | 'call' | 'screening'
type Menu = Tool | 'More controls' | 'Audio mixer' | 'Cameras' | 'Invitations'
export type Options = { initial?: Phase; group?: boolean; layout?: Layout; menu?: Menu; expanded?: boolean; pinned?: string; camera?: boolean; microphone?: boolean; hidden?: boolean }
const rooms = [{ name: 'Film Club', id: 'Film Club', icon: 'film' as const }]
const friends = (['maya', 'theo', 'nina'] as const).map((icon, i) => ({ icon, id: participants[i].id, name: participants[i].name }))
const self = participants[3]

export function Session({ initial = 'call', group = false, layout = 'Speaker', menu, expanded = false, pinned = '', camera: initialCamera = true, microphone = true, hidden = false }: Options) {
  const [railWidth, measure] = useState(0)
  const [toolbar, setToolbar] = useState<Element | null>(null)
  const [client] = useState(createQueryClient)
  const [threads, ready] = useState(new Map<string, string>())
  const [drafts] = useState(() => new Map())
  const [name, select] = useState(group ? 'Film Club' : 'Maya')
  const [phase, setPhase] = useState(initial)
  const [sheet, show] = useState<Menu | undefined>(menu)
  const [view, setView] = useState<Layout | 'Hidden'>(hidden ? 'Hidden' : layout)
  const [guests, invite] = useState<string[]>([])
  const [cameraOn, video] = useState(initialCamera)
  const [selfView, preview] = useState(true)
  const [mic, audio] = useState(microphone)
  const [pin, focus] = useState(pinned)
  const [tick, advance] = useState(0)
  const stage = useRef<HTMLDivElement>(null)
  const groupChat = name === 'Film Club'
  const active = phase !== 'chat'
  const readyToWatch = active && threads.size > 0
  const { full, expand } = useFullscreen(stage, readyToWatch, expanded)
  const film = phase === 'screening'
  const controlsVisible = useCinemaControls(stage, readyToWatch, full)
  const people = participants.slice(0, 3).filter(p => groupChat || name === p.name || guests.includes(p.name))
  const speaker = people[Math.floor(tick / 2) % people.length]
  const current = people.find(p => p.name === pin) ?? speaker
  const mix = useMix(active && tick % 2 === 0 ? speaker.name : undefined)
  useLayoutEffect(() => {
    const ids = new Map<string, string>()
    const disconnect = connectPreview(ids)
    ready(ids)
    return () => { client.clear(); disconnect() }
  }, [client])
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => advance(t => t + 1), 3000)
    return () => clearInterval(timer)
  }, [active])
  useLayoutEffect(() => {
    const theatre = stage.current && stage.current.closest('.aq-theatre')
    const rail = theatre && theatre.querySelector('.aq-rail')
    if (rail) return observeSize(([entry]) => measure(entry.contentRect.width), rail)
  }, [active, threads])
  const compact = railWidth < 540
  const overflow = railWidth < 325
  const modeInMenu = railWidth < 280
  function switchMode() {
    setPhase(film ? 'call' : 'screening')
    if (view === 'Hidden') setView('Speaker')
  }
  const mode = film ? 'Stop screening' : 'Start screening'
  const id = threads.get(name)
  if (!id) return null
  const callKey = <Key primary size="screening" className="order-first" onClick={() => {
    setView('Speaker')
    setPhase('call')
  }}><VideocameraIcon size={18} aria-hidden />Video call</Key>
  function choose(next: string) {
    select(next)
    show(undefined)
    invite([])
    focus('')
    advance(0)
  }
  function leave() {
    setPhase('chat')
    choose(name)
  }
  const thread = <LiveChat key={id} source={groupChat ? `group:${id}` : `direct:${id}`}
    drafts={drafts} userId={selfId} finding={false} closeSearch={() => show(undefined)} />
  const selection = { selected: name, choose }
  const list = sheet === 'Rooms' ? rooms : sheet === 'Friends' ? friends : [...rooms, ...friends]
  const dialog = sheet && <div className={aqua.dialogMount}>
    <Sheet title={sheet} close={() => show(undefined)}>
      {sheet === 'More controls' ? <>
        <Key onClick={() => show('Audio mixer')}>Audio mixer</Key>
        <Key onClick={() => show('Cameras')}>Cameras</Key>
        {modeInMenu && <Key onClick={() => { switchMode(); show(undefined) }}>{mode}</Key>}
      </> : sheet === 'Audio mixer' ? <Mixer names={people.map(p => p.name)} mix={mix} />
        : sheet === 'Cameras' ? <>
          <SheetSection title="View">
            {(['Speaker', 'Filmstrip', 'Side by side', ...(film ? ['Hidden'] as const : [])] as const).map(item =>
              <Key key={item} primary={view === item || undefined} aria-pressed={view === item} onClick={() => { setView(item); show(undefined) }}>{item}</Key>)}
          </SheetSection>
          {!film && cameraOn && <Key onClick={() => { preview(!selfView); show(undefined) }}>{selfView ? 'Hide self-view' : 'Show self-view'}</Key>}
          <SheetSection title="Keep on screen">
            {people.map(p => <Key key={p.id} primary={pin === p.name || undefined} aria-pressed={pin === p.name} onClick={() => {
              focus(pin === p.name ? '' : p.name); setView('Speaker'); show(undefined)
            }}>{pin === p.name ? 'Unpin ' : 'Pin '}{p.name}</Key>)}
          </SheetSection>
          {people.length < friends.length && <Key onClick={() => show('Invitations')}>Invite friends</Key>}
        </> : sheet === 'Invitations' ? friends.filter(f => !people.some(p => p.id === f.id)).map(f =>
          <SheetLink key={f.id} icon={f.icon} open={() => { invite([...guests, f.name]); setView('Side by side'); show(undefined) }}>{'Invite ' + f.name}</SheetLink>)
        : sheet === 'Invites' ? <div className={aqua.empty}>No pending invitations</div>
        : list.map(p => <SheetLink key={p.id} icon={p.icon} open={() => choose(p.id)}>{p.name}</SheetLink>)}
    </Sheet>
  </div>
  const mixerOpen = sheet === 'Audio mixer'
  const camerasOpen = sheet === 'Cameras' || sheet === 'Invitations'
  const Mic = mic ? MicrophoneIcon : MicrophoneOffIcon
  const Cam = cameraOn ? VideocameraIcon : VideocameraOffIcon
  const Full = full ? MinimizeIcon : FullScreenIcon
  const talking = tick % 2 === 0 && mix.gain(speaker.name) > 0 && mix.gain('Friends') > 0
  const all = [...people.filter(p => film || p !== current), ...(!film && cameraOn && selfView ? [self] : [])]
  const tiles = (view === 'Speaker' ? film ? [current] : cameraOn && selfView ? [self] : [] : all).map(p =>
    <li key={p.id} className={camera.cameraTile + (view === 'Filmstrip' ? '' : ' w-full!')}>
      {p.media}
      <span>{p.name === pin && <PinIcon size={14} />}{p.name}{mix.muted[p.name] && <VolumeCrossIcon size={14} />}{p === speaker && talking && <VolumeLoudIcon size={14} />}</span>
      {p !== self && <div className={camera.cameraActions}>
        <CallButton tile label={(mix.muted[p.name] ? 'Unmute ' : 'Mute ') + p.name + ' for me'} pressed={!!mix.muted[p.name]} onClick={() => mix.flip(p.name)}>
          {mix.muted[p.name] ? <VolumeCrossIcon size={14} /> : <VolumeLoudIcon size={14} />}
        </CallButton>
        <CallButton tile label={(pin === p.name ? 'Unpin ' : 'Pin ') + p.name}
          onClick={() => { focus(pin === p.name ? '' : p.name); setView('Speaker') }}>
          {pin === p.name ? <PinOffIcon size={14} /> : <PinIcon size={14} />}
        </CallButton>
      </div>}
    </li>)
  const main = film ? <BrowserPreview /> :
    <div className="relative h-full min-w-0 [&_canvas]:size-full [&_canvas]:object-cover [&_video]:size-full [&_video]:object-cover">
      <div key={current.id} className="h-full">{current.media}</div>
      <span className={aqua.keyFeedback + ' top-(--space-8) bottom-auto! flex items-center gap-(--space-6)'}>
        {pin && <PinIcon size={14} />}{current.name}
        {speaker === current && talking && <VolumeLoudIcon size={16} />}
      </span>
    </div>
  const screen = active && <TheatreLayout playing title={name} stage={<div ref={stage} className="relative h-full has-[+.aq-float-area:not([inert])]:[--inset-x:0%]">
    {view === 'Side by side' && tiles.length ? <SideBySide stage={main}>{tiles}</SideBySide> : <>
      {main}
      {full && view === 'Speaker' && <Speaker>{tiles}</Speaker>}
      {view === 'Filmstrip' && <Filmstrip>{tiles}</Filmstrip>}
    </>}
    {dialog}
  </div>} controls={<>
    <div className="mr-auto gap-(--space-6)">
      <RailButton label={mic ? 'Mute mic' : 'Unmute mic'} pressed={mic} onClick={() => audio(!mic)}><Mic size={18} /></RailButton>
      <RailButton label={cameraOn ? 'Turn camera off' : 'Turn camera on'} pressed={cameraOn} onClick={() => { video(!cameraOn); preview(true) }}><Cam size={18} /></RailButton>
      {overflow ? <RailButton label="More controls" pressed={!!sheet}
        onClick={() => show(sheet ? undefined : 'More controls')}><MenuDotsIcon size={18} /></RailButton> : <>
        <RailButton label="Audio mixer" pressed={mixerOpen} onClick={() => show(mixerOpen ? undefined : 'Audio mixer')}><VolumeLoudIcon size={18} /></RailButton>
        <RailButton label="Cameras" pressed={camerasOpen} onClick={() => show(camerasOpen ? undefined : 'Cameras')}><CameraIcon size={18} /></RailButton>
      </>}
    </div>
    {compact ? <>
      {!modeInMenu && <Key size="compact" primary={!film || undefined} aria-label={mode} title={mode} onClick={switchMode}>
        {film ? <StopIcon size={18} /> : <ClapperboardPlayIcon size={18} />}
      </Key>}
      <div data-window-variant="tomoshibi">
        <AnalogButton label="Leave call" light="amber" size="rail" tone="danger" onClick={leave}><EndCallIcon size={18} /></AnalogButton>
      </div>
    </> : <>
      <Key primary={!film || undefined} onClick={switchMode}>{mode}</Key>
      <RailButton label="Leave call" tone="danger" onClick={leave}>Leave call</RailButton>
    </>}
    <RailButton label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={expand}><Full size={18} /></RailButton>
  </>}>{thread}</TheatreLayout>
  return <QueryClientProvider client={client}>
    <div className={`contents
      ${compact ? '[&_.aq-rail]:gap-(--space-4) [&_.aq-rail>div:first-child]:gap-(--space-4)' : ''}
      ${active ? overlayControls : ''} ${full ? cinemaLayout : windowedLayout}
      ${active && !controlsVisible && !sheet ? idleCinema : ''}
      [&_.aq-start>.aq-icon]:hidden [&_.aq-bar]:grid-cols-[16%_repeat(4,minmax(0,1fr))_max(32%,274px)]!
      [&_.aq-bar]:@max-[710px]/aqua:grid-cols-[15%_repeat(4,minmax(0,1fr))_max(39%,215px)]!
      [&_.aq-bar]:@max-[535px]/aqua:grid-cols-[15%_repeat(4,minmax(0,1fr))_39%]! [&_.aq-long]:@max-[535px]/aqua:hidden
      [&_.aq-unit:popover-open]:fixed [&_.aq-unit:popover-open]:inset-0 [&_.aq-unit:popover-open]:size-full [&_.aq-unit:popover-open]:border-0 [&_.aq-unit:popover-open]:p-0
      [&_.aqua-window:has(.aq-case[data-screening=true])>.window-move]:inset-[0_var(--aq-bezel)_auto]!
      [&_.aqua-window:has(.aq-case[data-screening=true])>.window-move]:h-(--aq-bezel)!`}>
    <Console initiallyPowered initialApp="Lounge" onCloseLounge={leave}
      loungeDock={active && !full && view === 'Speaker' && tiles.length > 0 && <Speaker detached>{tiles}</Speaker>}
      appStatus={{ Lounge: { text: active ? name + ' · ' + (film ? 'Screening' : 'In call') : name } }}
      lounge={<Frame watching={active} screen={screen}>
        <Toolbar count={0} open={show} screen={() => setPhase('screening')} />
        {toolbar && createPortal(callKey, toolbar)}
        <div className={aqua.body} data-watch="false" ref={body => {
          if (body && body.parentElement) setToolbar(body.parentElement.querySelector('.aq-start'))
        }}>
          <aside className={aqua.stack + ' ' + aqua.nav}>
            <Panel title="Conversations"><Folder title="Rooms" entries={rooms} {...selection} /><Folder title="Direct" entries={friends} {...selection} /></Panel>
          </aside>
          <Panel title={name} center>{!active && thread}</Panel>
          <aside className={aqua.stack}>
            <Panel title={groupChat ? 'Members' : 'Direct chat'}>
              <Rows entries={friends.filter(person => groupChat || person.name === name)} {...selection} />
            </Panel>
            <Panel title="Screening"><Screening status="idle" /></Panel>
          </aside>
        </div>
        <div className={aqua.mark}><i />TOMOSHIBI</div>
        {!active && dialog}
      </Frame>} /></div>
  </QueryClientProvider>
}
