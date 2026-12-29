import { aqua } from './styles'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { UserPlusIcon, FullScreenIcon, MicrophoneIcon, MicrophoneOffIcon, MinimizeIcon, MonitorIcon, VideocameraIcon, VideocameraOffIcon, VolumeLoudIcon } from '@solar-icons/react/linear'
import { toast } from '../../../components/ui/toast'
import { Button } from '../../../components/ui/button'
import { watchBrowserSize } from '../../../features/browser/resize'
import { MobileKeyboard } from '../../../features/browser/mobile-keyboard'
import type { TouchTap } from '../../../features/browser/use-control-pad'
import { InviteToCall } from '../../../features/rooms/call-invite'
import { roomStatus } from '../../../features/rooms/room-contracts'
import type { LiveRoom } from '../../../features/rooms/live-api'
import { BrowserCall, browserControls, connectedStageStatus } from '../../../features/rooms/media/browser-call'
import type { BrowserProblem } from '../../../features/rooms/media/browser-health'
import { callMedia } from '../../../features/rooms/media/call-media'
import { Audio, Video } from '../../../features/rooms/media/tracks'
import { useSound } from '../../../shared/audio/use-sound'
import { CallButton, CameraDock } from '../camera-dock'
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

export function useLiveScreening({ room, inviteDirect, background, browse, restore, onLeave, onStart }: Options) {
  const client = useQueryClient()
  const play = useSound()
  const id = room ? room.id : null
  const [call, setCall] = useState(() => new BrowserCall(client, id, play))
  if (call.roomId !== id) setCall(new BrowserCall(client, id, play))
  const state = useSyncExternalStore(call.subscribe, call.getSnapshot, call.getSnapshot)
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
  const status = phase === 'connecting' ? 'Connecting…' : phase === 'reconnecting' ? 'Reconnecting…' : phase === 'leaving' ? 'Leaving…' : undefined
  const [fullscreen, setFullscreen] = useState(false)
  const floating = background && inCall && video && restore
    ? <FloatingScreening title={room ? room.name : 'Screening'} restore={restore}>
        <Video track={video} label="Shared browser video" />
      </FloatingScreening>
    : null
  const dock = !floating && <CameraDock key={id} fullscreenStage={fullscreen && watching ? stage : null} open={inCall} leave={() => void call.leave()} leaving={phase === 'leaving'} status={status || (sharing ? 'Sharing your screen' : undefined)}
    participants={state.cameras.map((tile, index) => ({
      id: tile.id, name: tile.name,
      media: tile.video && <Video track={tile.video} label={tile.name + ' camera'} />,
      local: index === 0,
    }))}
    controls={<CallControls connected={connected} microphone={microphone} camera={state.camera}
      sharing={sharing} browserActive={browser.active} audioBlocked={state.audioBlocked && !!state.audio.length}
      toggleDevice={call.toggleDevice} enableAudio={call.enableAudio}
      invite={callId && room ? () => setInviteId(callId) : undefined} />}
  />

  function screen(thread: ReactNode) {
    return <Session call={call}>
      {state.audio.map(({ id, track }) => <Audio key={id} track={track} />)}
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
          {watching && <Fullscreen fullscreen={fullscreen} setFullscreen={setFullscreen} />}
          {connected && browser.canStop && !browser.busy && <BrowserStop stop={call.stopBrowser} />}
        </>}>
        {thread}
      </TheatreLayout>
    </Session>
  }

  return { ...(floating && { floating }), invitation, watching, streaming: !!video, inCall, dock, screen, start, busy: inCall && !connected, callSize: connected ? state.cameras.length : undefined }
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

const waitingQuestions = [
  'What are we watching first?',
  'Which movie deserves a sequel?',
  'What is your ultimate comfort watch?',
  'Who would play you in a movie?',
  'What is the best snack for a watch party?',
]

export function BrowserLoading() {
  const [question, setQuestion] = useState(0)
  return <div className="flex max-w-[min(90%,32rem)] flex-col items-center gap-(--space-16) text-center text-(--lounge-video-ink)">
    <p role="status" className="m-0 opacity-70">Starting the shared browser…</p>
    <div aria-hidden className="text-(--lounge-gold) text-3xl">✦ ✦ ✦</div>
    <p className="m-0 text-sm uppercase tracking-widest text-(--lounge-gold)">While we tune in</p>
    <p className="m-0 text-xl">{waitingQuestions[question]}</p>
    <Button size="display" onClick={() => setQuestion((question + 1) % waitingQuestions.length)}>Next question →</Button>
  </div>
}
