import { aqua } from './styles'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CameraIcon, MenuDotsIcon, UserPlusIcon, FullScreenIcon, MicrophoneIcon, MicrophoneOffIcon, MinimizeIcon, MonitorIcon, VideocameraIcon, VideocameraOffIcon, VolumeLoudIcon } from '@solar-icons/react/linear'
import { toast } from '../../../components/ui/toast'
import rainyWindow from './rainy-window.webp'
import rainyStill from './rainy-window-still.webp'
import { watchBrowserSize } from '../../../features/browser/resize'
import { MobileKeyboard } from '../../../features/browser/mobile-keyboard'
import type { TouchTap } from '../../../features/browser/use-control-pad'
import { InviteToCall } from '../../../features/rooms/call-invite'
import { roomStatus } from '../../../features/rooms/room-contracts'
import type { LiveRoom } from '../../../features/rooms/live-api'
import { BrowserCall, browserControls, connectedStageStatus } from '../../../features/rooms/media/browser-call'
import type { BrowserProblem } from '../../../features/rooms/media/browser-health'
import { callMedia } from '../../../features/rooms/media/call-media'
import { Video } from '../../../features/rooms/media/tracks'
import { useSound } from '../../../shared/audio/use-sound'
import { CallButton, CameraDock, useCameraView } from '../camera-dock'
import type { CallMenu } from './audio-mixer'
import { CallPlayback } from './call-playback'
import { TheatreLayout } from './frame'
import { FloatingScreening } from '../floating-screening'
import { Key, BrowserStop, RailButton } from './parts'

type Options = {
  room?: LiveRoom
  inviteDirect?: boolean
  background?: boolean
  browse?: () => void
  restore?: () => void
  onLeave: () => void
  onStart: () => void
}

function screeningSession(call: BrowserCall) {
  type State = ReturnType<BrowserCall['getSnapshot']>
  let source: State
  let view: Omit<State, 'audio'>
  function read() {
    const current = call.getSnapshot()
    if (current === source) return view
    source = current
    const { audio, ...next } = current
    next.audioBlocked &&= audio.length > 0
    if (!view || (Object.keys(next) as (keyof typeof next)[]).some(key => view[key] !== next[key])) view = next
    return view
  }
  return { call, read }
}

export function useLiveScreening({ room, inviteDirect, background, browse, restore, onLeave, onStart }: Options) {
  const client = useQueryClient()
  const play = useSound()
  const id = room ? room.id : null
  const create = () => screeningSession(new BrowserCall(client, id, play))
  const [{ call, read }, setCall] = useState(create)
  if (call.roomId !== id) setCall(create())
  const state = useSyncExternalStore(call.subscribe, read, read)
  const { phase, error, video, sharing, microphone, browserInputIdentity } = state
  const inCall = phase !== 'idle'
  const connected = phase === 'connected'
  const browser = browserControls(state)
  const watching = !background && inCall && (browser.active || !!video || sharing)
  const previous = useRef({ call, inCall })
  const missing = call.browserProblem()
  const retry = !background && call.canRetryBrowser()
  useEffect(() => {
    if (!error || missing) return
    const key = 'screening-' + id
    const action = retry ? { label: 'Retry', onAction: () => {
      if (call.canRetryBrowser() && call.getSnapshot().error === error) void call.startBrowser()
    } } : undefined
    toast.error(error, { id: key, action })
    if (connected) return () => toast.dismiss(key)
  }, [call, id, error, retry, connected, missing])
  useEffect(() => {
    const last = previous.current
    previous.current = { call, inCall }
    if (last.call === call && last.inCall && !inCall) onLeave()
  }, [call, inCall, onLeave])

  const view = useCameraView(inCall)
  const [menu, open] = useState<CallMenu>()
  const [inviteId, setInviteId] = useState<string>()
  const callId = inviteDirect ? call.connectedCallId : undefined
  if (!inCall && inviteId) setInviteId(undefined)
  const invitation = room && callId && callId === inviteId ? <InviteToCall key={callId} sessionId={room.id}
    participants={state.cameras} callId={callId} close={() => setInviteId(undefined)} /> : null

  function start(mode?: 'call' | 'screening' | 'join', expectedCallId?: string) {
    if (!room) return
    onStart()
    if (mode === 'call') void call.connect()
    else if (mode === 'join') void call.connect('join', expectedCallId)
    else void call.connect(connected || roomStatus(room) === 'idle' ? 'start' : 'join')
  }

  const [stage, setStage] = useState<HTMLDivElement | null>(null)
  const [stalled, setStalled] = useState<BrowserProblem>('')
  const monitor = watching && connected && state.hasBrowserVideo && state.browserCommand === 'idle'
  useEffect(() => {
    const element = monitor && stage && stage.querySelector('video')
    if (element) return call.watchBrowserHealth(element, setStalled)
  }, [monitor, stage, video, call, state.browserInput])
  const problem = missing || (monitor && stalled)
  const send = !browser.stopping && !problem && !background && connected && browserInputIdentity ? call.sendBrowserInput : undefined
  const keyboardInput = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (stage && send && browserInputIdentity) return watchBrowserSize(stage, send, keyboardInput.current)
  }, [stage, send, browserInputIdentity])
  useEffect(() => {
    if (send && browserInputIdentity && navigator.maxTouchPoints > 0) return call.watchEditableFields(browserInputIdentity)
  }, [call, send, browserInputIdentity])
  const openKeyboard: TouchTap = point => {
    const field = keyboardInput.current
    if (field && call.isEditableBrowserPoint(point)) field.focus({ preventScroll: true })
  }
  const status = phase === 'connecting' ? 'Connecting…' : phase === 'reconnecting' ? 'Reconnecting…' : undefined
  const [fullscreen, setFullscreen] = useState(false)
  const floating = background && inCall && video && restore
    ? <FloatingScreening title={room ? room.name : 'Screening'} restore={restore}>
        <Video track={video} label="Shared browser video" />
      </FloatingScreening>
    : null
  if (menu && (!inCall || floating || invitation)) open(undefined)
  const overlay = inCall && <>
    <CallPlayback key={id} call={call} view={view} menu={menu} open={open} fullscreen={fullscreen} />
    {invitation}
  </>
  function more() {
    setInviteId(undefined)
    open(menu ? undefined : 'More controls')
  }
  const dock = !floating && <CameraDock key={id} view={view} fullscreenStage={fullscreen && watching ? stage : null} open={inCall} leave={() => call.leave()} status={status || (sharing ? 'Sharing your screen' : undefined)}
    participants={state.cameras.map((tile, index) => ({
      id: tile.id, name: tile.name,
      media: tile.video && <Video track={tile.video} label={tile.name + ' camera'} />,
      local: index === 0,
    }))}
    controls={<>
      <CallControls connected={connected} microphone={microphone} camera={state.camera}
        sharing={sharing} browserActive={browser.active} audioBlocked={state.audioBlocked}
        toggleDevice={call.toggleDevice} enableAudio={call.enableAudio}
        invite={callId && room ? () => setInviteId(callId) : undefined} />
      {!watching && <CallButton label="More controls" disabled={!connected} aria-expanded={!!menu} onClick={more}>
        <MenuDotsIcon size={16} />
      </CallButton>}
    </>}
  />

  function screen(thread: ReactNode) {
    return <Session call={call}>
      <TheatreLayout playing={watching} fullscreen={fullscreen} title={room ? room.name : ''}
        stage={<div ref={setStage} className={aqua.browser + ' relative grid place-items-center overflow-hidden [container-type:size] has-[+.aq-float-area:not([inert])]:[--inset-x:0%]'}>
          {watching && video && browse && !fullscreen && <div className="absolute top-(--space-8) left-(--space-8) z-1">
            <Key onClick={browse}>Open Lounge</Key>
          </div>}
          {video && !floating && <Video track={video} label="Shared browser video" controlled onInput={send} onTouchTap={openKeyboard} />}
          {watching && problem && <span className={aqua.keyFeedback} role="status">
            {problem === 'input' ? 'Browser controls aren’t responding.' : 'Browser video has stalled.'}{' '}
            {browser.canStop ? (fullscreen ? 'Wait or open Video options (…) and choose Stop Browser.' : 'Wait or choose Stop Browser.') : 'Waiting for the stream to resume.'}
          </span>}
          {watching && !video && browser.starting && phase === 'connected' && <BrowserLoading />}
          {watching && !problem && (!video || browser.stopping || phase === 'reconnecting') && !(browser.starting && !video && phase === 'connected') &&
            <span className={aqua.keyFeedback} role="status">{phase === 'reconnecting' ? 'Reconnecting…' : connectedStageStatus(state)}</span>}
        </div>}
        controls={<>
          {send && <MobileKeyboard key={browserInputIdentity} send={send} inputRef={keyboardInput} />}
          {watching && (fullscreen ? <>
            <RailButton label="Audio mixer" onClick={() => open('Audio mixer')}><VolumeLoudIcon size={18} /></RailButton>
            <RailButton label="Cameras" onClick={() => open('Cameras')}><CameraIcon size={18} /></RailButton>
          </> : <RailButton label="More controls" aria-expanded={!!menu} pressed={!!menu} onClick={more}>
            <MenuDotsIcon size={18} />
          </RailButton>)}
          {watching && <Fullscreen fullscreen={fullscreen} setFullscreen={setFullscreen} />}
          {connected && browser.canStop && !browser.busy && <BrowserStop stop={call.stopBrowser} />}
        </>}>
        {thread}
      </TheatreLayout>
    </Session>
  }

  return { ...(floating && { floating }), overlay, watching, streaming: !!video, inCall, dock, screen, start, busy: inCall && !connected, callSize: connected ? state.cameras.length : undefined }
}

export function CallControls({ connected, microphone, camera, sharing, audioBlocked, browserActive, toggleDevice, enableAudio, invite }: {
  connected: boolean; microphone: boolean; camera: boolean; sharing: boolean; audioBlocked: boolean; browserActive: boolean
  toggleDevice: (device: 'microphone' | 'camera' | 'screen') => void
  enableAudio: () => void
  invite?: () => void
}) {
  const Mic = microphone ? MicrophoneIcon : MicrophoneOffIcon
  const Camera = camera ? VideocameraIcon : VideocameraOffIcon
  return <>
    <CallButton disabled={!connected} data-mic
      pressed={microphone} label={microphone ? 'Mute mic' : 'Unmute mic'} onClick={() => toggleDevice('microphone')}>
      <Mic size={16} />
    </CallButton>
    <CallButton disabled={!connected} data-camera pressed={camera}
      label={camera ? 'Turn camera off' : 'Turn camera on'} onClick={() => toggleDevice('camera')}>
      <Camera size={16} />
    </CallButton>
    {(sharing || (!browserActive && typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function')) &&
      <CallButton disabled={!connected} label={sharing ? 'Stop sharing' : 'Share tab'}
        data-sharing={sharing} pressed={sharing} onClick={() => toggleDevice('screen')}><MonitorIcon size={16} /></CallButton>}
    {invite && <CallButton label="Invite to call" onClick={invite}>
      <UserPlusIcon size={16} />
    </CallButton>}
    {audioBlocked &&
      <CallButton label="Enable audio" onClick={enableAudio}><VolumeLoudIcon size={16} /></CallButton>}
  </>
}

export function Session({ call, children }: { call: BrowserCall; children: ReactNode }) {
  useEffect(() => {
    const stop = call.watch()
    callMedia.add(call.getSnapshot)
    return () => {
      callMedia.delete(call.getSnapshot)
      if (stop) stop()
    }
  }, [call])
  return children
}

function isExpanded(pane: HTMLElement) {
  return pane.hasAttribute('popover') && pane.matches(':popover-open')
}

export function Fullscreen({ fullscreen, setFullscreen }: { fullscreen: boolean; setFullscreen: (value: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const pane = ref.current && ref.current.closest<HTMLElement>('.aq-unit')
    if (!pane) return
    const change = () => {
      const open = isExpanded(pane)
      if (!open) pane.removeAttribute('popover')
      setFullscreen(document.fullscreenElement === pane || open)
    }
    pane.addEventListener('toggle', change)
    document.addEventListener('fullscreenchange', change)
    return () => {
      pane.removeEventListener('toggle', change)
      document.removeEventListener('fullscreenchange', change)
      setFullscreen(false)
      if (document.fullscreenElement === pane) void document.exitFullscreen().catch(() => {})
      pane.removeAttribute('popover')
    }
  }, [setFullscreen])
  async function expand() {
    const pane = ref.current && ref.current.closest<HTMLElement>('.aq-unit')
    if (!pane) return
    if (document.fullscreenElement === pane) return document.exitFullscreen()
    if (isExpanded(pane)) {
      pane.removeAttribute('popover')
      setFullscreen(false)
      return
    }
    if (document.fullscreenEnabled) {
      try {
        await pane.requestFullscreen()
        return
      } catch {}
    }
    if (typeof pane.showPopover === 'function') {
      pane.setAttribute('popover', 'manual')
      pane.showPopover()
      return
    }
    toast.error('Fullscreen is unavailable here.')
  }
  const Icon = fullscreen ? MinimizeIcon : FullScreenIcon
  return <RailButton ref={ref} label={fullscreen ? 'Exit fullscreen' : 'Expand browser stream'} onClick={expand}>
    <Icon size={18} />
  </RailButton>
}

export function BrowserLoading() {
  return <div className="grid size-full place-items-center overflow-hidden bg-(--media-background) [container-type:size]">
    <div className="relative h-[min(100%,70cqw)] w-[min(100%,200cqh)] [container-type:size]">
      <picture aria-hidden="true" className="after:absolute after:inset-0 after:bg-[repeating-linear-gradient(var(--tomoshibi-scanline)_0_1px,transparent_1px_3px)] after:opacity-40">
        <source media="(prefers-reduced-motion: reduce)" srcSet={rainyStill} />
        <img src={rainyWindow} alt="" className="absolute inset-0 size-full object-cover [image-rendering:pixelated]" />
      </picture>
      <div role="status" className="absolute inset-x-0 bottom-0 flex min-h-[28%] flex-col items-center justify-center
        gap-(--space-8) text-center font-semibold leading-tight tracking-tight text-(--hardware-ivory)
        text-[length:clamp(var(--type-body),min(4cqh,3.9cqw),var(--text-3xl))]
        [@container(height<14rem)]:flex-row [@container(width<14rem)]:bg-(--media-background)">
        <svg aria-hidden="true" viewBox="0 0 40 40" className="size-[clamp(var(--space-20),6cqh,2.5rem)] shrink-0 fill-current">
          <path className="fill-(--lounge-gold-light)" d="M20 17C15 17 13 22 9 26C4 32 8 38 14 36Q20 33 26 36C32 38 36 32 31 26C27 22 25 17 20 17" />
          {[[5, 16, -24], [14, 8, -9], [26, 8, 9], [35, 16, 24]].map(([x, y, angle], index) =>
            <ellipse key={x} cx={x} cy={y} rx={4} ry={6} transform={`rotate(${angle} ${x} ${y})`}
              className="motion-safe:animate-[aq-paw_1.24s_ease-out_infinite]"
              style={{ animationDelay: `${index * 180 - 1240}ms` }} />
          )}
        </svg>
        Starting the shared browser…
      </div>
    </div>
  </div>
}
