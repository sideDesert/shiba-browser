import clip from '../src/features/welcome/spring.mp4'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type ComponentProps } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { Console, type ApplicationShell } from '../src/application/application'
import { ConnectedLounge } from '../src/features/lounge/live-application'
import { createQueryClient } from '../src/lib/query'
import { MobileKeyboard } from '../src/features/browser/mobile-keyboard'
import { BrowserStop } from '../src/application/lounge/aqua/parts'
import { aqua } from '../src/application/lounge/aqua/styles'
import { TheatreLayout } from '../src/application/lounge/aqua/frame'
import { CallControls } from '../src/application/lounge/aqua/live-screening'
import { FloatingScreening } from '../src/application/lounge/floating-screening'
import { Key } from '../src/components/ui/aqua-key'
import { CameraDock, useCameraView } from '../src/application/lounge/camera-dock'
import { participants } from './lounge/cameras'
import { connectPreview, selfId, type Scenario } from './application-data'

const usePreviewScreening: ComponentProps<typeof ConnectedLounge>['useScreening'] = ({ room, background, browse, restore, onStart, onLeave }) => {
  const [phase, setPhase] = useState<'lobby' | 'call' | 'screening'>('lobby')
  const [devices,set] = useState({microphone:false,camera:false,screen:false})
  const streaming = phase === 'screening'
  const watching = streaming && !background
  function leaveCall(){
    setPhase('lobby')
    set({microphone:false,camera:false,screen:false})
    onLeave()
  }
  const inCall = phase !== 'lobby'
  const view = useCameraView(inCall)
  useEffect(() => {
    if (!inCall) return
    function leave(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) leaveCall()
    }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [inCall,onLeave])
  return {
    ...(streaming && background && restore && {floating:<FloatingScreening title={room ? room.name : 'Screening'} restore={restore}><BrowserPreview/></FloatingScreening>}),
    overlay: false, watching, streaming, inCall, busy: false, callSize: inCall ? participants.length : undefined,
    start: mode => {
      onStart()
      setPhase(mode==='call' || (!inCall && room && room.screeningState === 'call') ? 'call' : 'screening')
    },
    dock: <CameraDock view={view} participants={participants} open={inCall} leave={leaveCall} controls={<CallControls
      connected microphone={devices.microphone} camera={devices.camera} sharing={devices.screen}
      toggleDevice={key=>set(prev=>({...prev,[key]:!prev[key]}))} browserActive={streaming} audioBlocked={false} enableAudio={()=>{}}/>} />,
    screen: thread => <Theatre playing={watching} browse={browse} title={room ? room.name : ''} stop={() => setPhase('call')}>{thread}</Theatre>,
  }
}

function Desktop({ lounge, loungeDock, floatingScreening, appStatus, notices, notificationCount, onLoungeVisible, onCloseLounge }: ComponentProps<typeof ApplicationShell>) {
  return <Console initiallyPowered initialApp="Lounge" {...{ lounge, loungeDock, floatingScreening, appStatus, notices, notificationCount, onLoungeVisible, onCloseLounge }} />
}

function Startup(props: ComponentProps<typeof ApplicationShell>) {
  return <Console {...props} initiallyPowered={false} />
}

export function Application({ powered = true, scenario }: { powered?: boolean; scenario?: Scenario }) {
  const [client] = useState(createQueryClient)
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => {
    const disconnect = connectPreview(undefined, scenario)
    setReady(true)
    return () => { client.clear(); disconnect() }
  }, [client, scenario])
  return <QueryClientProvider client={client}>
    {ready && <ConnectedLounge userId={selfId} canUpload Shell={powered ? Desktop : Startup} useScreening={usePreviewScreening} />}
  </QueryClientProvider>
}

export function BrowserPreview({ playing = true }: { playing?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = video.current!
    if (playing) void el.play().catch(() => {})
    else el.pause()
  }, [playing])
  return (
    <div className={aqua.browser}>
      <video ref={video} src={clip} aria-label="Shared browser preview" muted preload="auto" playsInline loop />
    </div>
  )
}
function Theatre({ title, children, stop, browse, playing = true }: { browse?:()=>void; playing?: boolean; stop: () => void; title: string; children: ReactNode }) {
  const [feedback, setFeedback] = useState('')
  const timeout = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(timeout.current), [])
  return <TheatreLayout playing={playing} title={title}
    stage={<>
      <BrowserPreview playing={playing} />
      {playing && browse && <div className="absolute left-2 top-2"><Key onClick={browse}>Open Lounge</Key></div>}
      {feedback && <span className={aqua.keyFeedback} role="status">{feedback}</span>}
    </>}
    controls={<>
        <MobileKeyboard send={input => {
          const key = input.type === 'key_press' ? input.data.key : ''
          setFeedback(key.length > 1 ? key : 'Typing…')
          clearTimeout(timeout.current)
          timeout.current = window.setTimeout(() => setFeedback(''), 650)
        }} />
        <BrowserStop stop={stop} />
    </>}>
    {children}
  </TheatreLayout>
}
