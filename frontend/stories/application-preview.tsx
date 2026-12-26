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
import { CameraDock } from '../src/application/lounge/camera-dock'
import { participants } from './lounge/cameras'
import { connectPreview, selfId } from './application-data'

const usePreviewScreening: ComponentProps<typeof ConnectedLounge>['useScreening'] = ({ room }) => {
  const [phase, setPhase] = useState<'lobby' | 'call' | 'screening'>('lobby')
  const watching = phase === 'screening'
  const inCall = phase !== 'lobby'
  useEffect(() => {
    if (!inCall) return
    function leave(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) setPhase('lobby')
    }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [inCall])
  return {
    invitation: null, watching, streaming: watching, inCall, busy: false, callSize: inCall ? participants.length : undefined,
    start: () => setPhase(!inCall && room && room.screeningState === 'call' ? 'call' : 'screening'),
    dock: <CameraDock participants={participants} open={inCall} leave={() => setPhase('lobby')} />,
    screen: thread => <Theatre playing={watching} title={room ? room.name : ''} stop={() => setPhase('call')}>{thread}</Theatre>,
  }
}

function Desktop({ lounge, loungeDock, appStatus, onLoungeVisible, onCloseLounge }: ComponentProps<typeof ApplicationShell>) {
  return <Console initiallyPowered initialApp="Lounge" {...{ lounge, loungeDock, appStatus, onLoungeVisible, onCloseLounge }} />
}

function Startup(props: ComponentProps<typeof ApplicationShell>) {
  return <Console {...props} initiallyPowered={false} />
}

export function Application({ powered = true }: { powered?: boolean }) {
  const [client] = useState(createQueryClient)
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => {
    const disconnect = connectPreview()
    setReady(true)
    return () => { client.clear(); disconnect() }
  }, [client])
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
function Theatre({ title, children, stop, playing = true }: { playing?: boolean; stop: () => void; title: string; children: ReactNode }) {
  const [feedback, setFeedback] = useState('')
  const timeout = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(timeout.current), [])
  return <TheatreLayout playing={playing} title={title}
    stage={<>
      <BrowserPreview playing={playing} />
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
