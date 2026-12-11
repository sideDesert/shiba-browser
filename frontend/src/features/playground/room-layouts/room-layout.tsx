import { ChatMessage } from '../../../components/ui/chat-message'
import { createResizableController, SplitPane } from '../../../components/ui/split-pane'
import { Feedback } from '../../../components/ui/feedback'
import { MessageComposer, MessageLog } from '../../../components/ui/message-composer'
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Button } from '../../../components/ui/button'
import { Avatar } from '../../../components/ui/avatar'
import { IconTooltipButton } from '../../../components/ui/icon-tooltip-button'
import { ChatRoundDotsIcon as ChatRoundDotsBoldIcon } from '@solar-icons/react/bold'
import { ChatRoundDotsIcon, ClapperboardIcon, CloseIcon, GamepadMinimalisticIcon, MicrophoneOffIcon, PanelRightCloseIcon, PanelRightOpenIcon, PlayIcon, ScreenShareIcon, SoundwaveIcon, UsersGroupRoundedIcon } from '@solar-icons/react/linear'
import { ParticipantHeading, ScreeningActions, ScreeningPlaceholder } from '../../rooms/media/screening-controls'
import { ParticipantTile } from '../../rooms/media/participant-tile'
import { WindowControls } from '../../../components/ui/window'
import { previewPortrait } from '../portrait'
import { CopyCodeButton } from '../../../components/ui/copy-code-button'
import './room-layout.css'
import './room-window-controls.css'
import './room-chat.css'

const demoParticipants = [
  { id: 'you', name: 'You', initials: 'YO' },
  { id: 'maya', name: 'Maya', initials: 'MA' },
  { id: 'jordan', name: 'Jordan', initials: 'JO' },
  { id: 'leena', name: 'Leena', initials: 'LE' },
  { id: 'elliot', name: 'Elliot', initials: 'EL' },
  { id: 'nina', name: 'Nina', initials: 'NI' },
  { id: 'sam', name: 'Sam', initials: 'SA' },
  { id: 'imani', name: 'Imani', initials: 'IM' },
  { id: 'theo', name: 'Theo', initials: 'TH' },
].map(person => ({ ...person, portrait: previewPortrait(person.id) }))
const initialMessages = [
  { id: 1, author: 'Maya', authorId: 'maya', time: '4:12 PM', text: 'Is this the short with the harbor scene?' },
  { id: 2, author: 'Jordan', authorId: 'jordan', time: '4:13 PM', text: 'Yep! Give me a second to grab my headphones.' },
  { id: 3, author: 'Maya', authorId: 'maya', time: '4:14 PM', text: 'Ready whenever you are 🍿' },
]
export type PreviewParticipant = { id: string; name: string; initials: string; portrait?: string }
type Direction = 'rail' | 'speaker' | 'gallery'

function CameraTile({ person, isFeatured, isMinimized, cameraEnabled, microphoneEnabled, onGiveBrowserControl, onToggleFeatured, onToggleMinimized, onToggleCamera, onToggleMicrophone }: {
  person: PreviewParticipant
  isFeatured: boolean
  isMinimized: boolean
  cameraEnabled: boolean
  microphoneEnabled: boolean
  onGiveBrowserControl?: () => void
  onToggleFeatured: () => void
  onToggleMinimized: () => void
  onToggleCamera: () => void
  onToggleMicrophone: () => void
}) {
  const [failedPortrait, setFailedPortrait] = useState<string>()
  const portrait = cameraEnabled && person.portrait !== failedPortrait ? person.portrait : undefined
  const isLocalParticipant = person.id === 'you'
  const isSpeaking = person.id === 'maya' && !isMinimized
  return <ParticipantTile name={person.name} className="room-concept-tile" data-person={person.id}
    featured={isFeatured} minimized={isMinimized} data-speaking={isSpeaking || undefined}
    deviceIconSize={16} resizeIconSize={16} onToggleFeatured={onToggleFeatured} onToggleMinimized={onToggleMinimized}
    initials={person.initials} media={portrait ? <img src={portrait} alt="" draggable={false} onError={() => setFailedPortrait(portrait)} /> : undefined}
    status={<>
      {isSpeaking && <SoundwaveIcon aria-label="Speaking" size={14} />}
      {isLocalParticipant && !microphoneEnabled && <MicrophoneOffIcon aria-label="Microphone muted" size={13} />}
    </>}
    devices={!isMinimized && isLocalParticipant ? {
      camera: cameraEnabled, microphone: microphoneEnabled,
      microphoneLabel: microphoneEnabled ? 'Mute microphone' : 'Unmute microphone',
      onToggleMicrophone, onToggleCamera,
    } : undefined}
    extraAction={!isMinimized && onGiveBrowserControl && <IconTooltipButton
      aria-label={'Give browser control to ' + person.name} onClick={onGiveBrowserControl}><GamepadMinimalisticIcon size={16} /></IconTooltipButton>}
  />
}

export function RoomLayout({ direction, defaultRosterWidth, roomName = 'Film Club', embedded = false, onCallChange, screening }: {
  direction: Direction
  defaultRosterWidth: number
  roomName?: string
  embedded?: boolean
  onCallChange?: (isJoined: boolean) => void
  screening?: { participants: PreviewParticipant[]; media: ReactNode }
}) {
  const [microphoneEnabled, setMicrophoneEnabled] = useState(false)
  const [cameraEnabled, setCameraEnabled] = useState(true)
  const [videosHidden, setVideosHidden] = useState(false)
  const [rosterLayout] = useState(createResizableController)
  const [minimizedParticipantIds, setMinimizedParticipantIds] = useState<string[]>([])
  const [featuredParticipantId, setFeaturedParticipantId] = useState<string | null>(direction === 'speaker' ? 'maya' : null)
  const [isChatOpen, setChatOpen] = useState(false)
  const [hasUnreadMessages, setHasUnreadMessages] = useState(!screening)
  const [messageDraft, setMessageDraft] = useState('')
  const [messages, setMessages] = useState(screening ? [] : initialMessages)
  const [isSharingTab, setSharingTab] = useState(false)
  const [hasJoinedCall, setHasJoinedCall] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [windowDisplay, setWindowDisplay] = useState<'open' | 'minimized' | 'closed'>('open')
  const [browserController, setBrowserController] = useState<PreviewParticipant | null>(null)
  const roomWindow = useRef<HTMLElement>(null)
  const videoList = useRef<HTMLDivElement>(null)
  const chatButton = useRef<HTMLButtonElement>(null)
  const chatInput = useRef<HTMLInputElement>(null)
  const chatLog = useRef<HTMLDivElement>(null)
  const chatId = useId()
  const rosterId = useId()
  const hasRoster = hasJoinedCall && !videosHidden
  const participants = screening ? screening.participants : demoParticipants
  const shareLabel = isSharingTab ? 'Stop sharing' : 'Share tab'
  const minimizedParticipants = participants.filter(person => minimizedParticipantIds.includes(person.id))
  const visibleParticipants = participants.filter(person => !minimizedParticipantIds.includes(person.id))
  const featuredParticipant = visibleParticipants.find(person => person.id === featuredParticipantId)
  const regularParticipants = visibleParticipants.filter(person => person !== featuredParticipant)
  const orderedParticipants = featuredParticipant
    ? [featuredParticipant, ...regularParticipants, ...minimizedParticipants]
    : [...visibleParticipants, ...minimizedParticipants]
  const hasFewVisibleVideos = minimizedParticipants.length > 0 && visibleParticipants.length <= 2
  const videoHeightMultiplier = 1 + minimizedParticipants.length / (2 * participants.length)
  const ChatIcon = isChatOpen ? ChatRoundDotsBoldIcon : ChatRoundDotsIcon

  useEffect(() => {
    const onFullscreen = () => setFullscreen(document.fullscreenElement === roomWindow.current)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => document.removeEventListener('fullscreenchange', onFullscreen)
  }, [])

  useEffect(() => {
    if (isChatOpen && chatLog.current) chatLog.current.scrollTop = chatLog.current.scrollHeight
  }, [isChatOpen, messages])

  function toggleChat() {
    setChatOpen(!isChatOpen)
    if (isChatOpen) {
      if (chatButton.current) chatButton.current.focus()
    } else {
      setHasUnreadMessages(false)
      requestAnimationFrame(() => { if (chatInput.current) chatInput.current.focus() })
    }
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = messageDraft.trim()
    if (!text) return
    const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date())
    setMessages(previous => [...previous, { id: previous.length + 1, author: 'You', authorId: 'you', time, text }])
    setMessageDraft('')
    if (chatInput.current) chatInput.current.focus()
  }

  function renderChat() {
    return <section id={chatId} className="room-concept-chat" aria-label="Room chat" onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
        event.stopPropagation()
        toggleChat()
      }
    }}>
      <header><h2>Room chat</h2><IconTooltipButton aria-label="Close chat" onClick={toggleChat}><CloseIcon size={15} /></IconTooltipButton></header>
      <MessageLog className="concept-chat-log" label="Messages" ref={chatLog}>
        {messages.map(message => <ChatMessage key={message.id} time={message.time} author={message.author} own={message.authorId === 'you'}
          avatar={<Avatar size="small" name={message.author} src={previewPortrait(message.authorId)} />}>
          {message.text}
        </ChatMessage>)}
      </MessageLog>
      <form onSubmit={sendMessage}>
        <MessageComposer ref={chatInput} value={messageDraft} onValueChange={setMessageDraft} maxLength={500} placeholder="Message the room…" aria-label="Message the room" canSend={Boolean(messageDraft.trim())} focusableWhenDisabled />
      </form>
    </section>
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (roomWindow.current) await roomWindow.current.requestFullscreen()
  }

  function leaveCall() {
    setHasJoinedCall(false)
    if (onCallChange) onCallChange(false)
    setChatOpen(false)
    setMicrophoneEnabled(false)
    setBrowserController(null)
    setVideosHidden(false)
  }

  function toggleFeatured(participantId: string) {
    const nextFeaturedParticipantId = featuredParticipantId === participantId ? null : participantId
    setFeaturedParticipantId(nextFeaturedParticipantId)
    if (nextFeaturedParticipantId) requestAnimationFrame(() => {
      if (videoList.current) videoList.current.scrollTop = 0
    })
  }

  return <section ref={roomWindow} className="room-concept" data-direction={direction}
    data-window-hidden={windowDisplay !== 'open' || undefined} data-embedded={embedded || undefined}
    aria-label={roomName + (embedded ? ' screening' : ' window')}>
    {windowDisplay !== 'open' && <Button className="concept-reopen" variant="ghost" onClick={() => setWindowDisplay('open')}>
      {(windowDisplay === 'closed' ? 'Open ' : 'Restore ') + roomName}
    </Button>}
    {!screening && <header className="room-concept-titlebar">
      <div className="concept-identity">
        {!embedded && <WindowControls mode="fullscreen" className="concept-window-lights" maximized={fullscreen}
          onClose={async () => {
            if (document.fullscreenElement === roomWindow.current) await document.exitFullscreen()
            leaveCall()
            setWindowDisplay('closed')
          }}
          onMinimize={async () => {
            if (document.fullscreenElement === roomWindow.current) await document.exitFullscreen()
            setWindowDisplay('minimized')
          }} onMaximize={toggleFullscreen} />}
        <ClapperboardIcon size={13} aria-hidden="true" /><h1>{roomName}</h1>
      </div>
      <div className="concept-window-actions">
        {hasJoinedCall && <>
          <IconTooltipButton className="concept-share" iconOnly={false} variant="ghost" tooltipClassName="concept-share-tooltip" tooltipSide="bottom" aria-label={shareLabel}
            aria-pressed={isSharingTab} onClick={() => setSharingTab(!isSharingTab)}>
            <ScreenShareIcon size={13} /><span>{shareLabel}</span>
          </IconTooltipButton>
          <IconTooltipButton tooltipSide="bottom"
            aria-label={videosHidden ? 'Restore all videos' : 'Minimize all videos'} aria-controls={hasRoster ? rosterId : undefined}
            aria-pressed={videosHidden} onClick={() => {
              if (videosHidden) rosterLayout.expand(rosterId)
              else rosterLayout.collapse(rosterId)
            }}>
            {videosHidden ? <PanelRightOpenIcon size={13} /> : <PanelRightCloseIcon size={13} />}
          </IconTooltipButton>
        </>}
        <CopyCodeButton value={roomName.toUpperCase().replaceAll(' ', '-')} variant="toolbar" />
      </div>
    </header>}
    <SplitPane dividerLabel="Resize participant videos" className="room-concept-layout" controller={rosterLayout}
      onLayoutChange={layout => { if (layout.length === 2) setVideosHidden(layout[1] === 0) }}
      primaryClassName="room-concept-stream-pane" primaryMinSize={hasJoinedCall ? 16 : undefined}
      secondaryClassName="room-concept-roster-pane" secondaryId={rosterId}
      secondarySize={{ initial: `${defaultRosterWidth}px`, min: '216px', max: '480px' }}
      onDividerKeyDown={event => event.stopPropagation()}
      secondary={hasJoinedCall &&
        <aside className="room-concept-roster" aria-label="Participants">
          <div ref={videoList} className="concept-video-grid" data-few-videos={hasFewVisibleVideos || undefined}
            style={{ '--concept-video-height-multiplier': videoHeightMultiplier } as CSSProperties}
            tabIndex={0} role="region" aria-label="Participant videos"
            onKeyDown={event => { if (event.key.startsWith('Arrow')) event.stopPropagation() }}>
            <ParticipantHeading count={participants.length} icon={<UsersGroupRoundedIcon size={18} />} />
            {orderedParticipants.map(person => <CameraTile key={person.id} person={person}
              isFeatured={featuredParticipantId === person.id} isMinimized={minimizedParticipantIds.includes(person.id)}
              cameraEnabled={person.id !== 'you' || cameraEnabled}
              onGiveBrowserControl={person.id !== 'you' && !browserController ? () => setBrowserController(person) : undefined}
              microphoneEnabled={microphoneEnabled} onToggleMicrophone={() => setMicrophoneEnabled(!microphoneEnabled)} onToggleCamera={() => setCameraEnabled(!cameraEnabled)}
              onToggleFeatured={() => toggleFeatured(person.id)}
              onToggleMinimized={() => setMinimizedParticipantIds(previous => previous.includes(person.id) ? previous.filter(id => id !== person.id) : [...previous, person.id])} />)}
          </div>
        </aside>}
    >
      <div className="room-concept-stage" data-remote-controlled={Boolean(browserController) || undefined}>
        {hasJoinedCall ? (screening ? screening.media : <img className="room-concept-stream" src="/assets/wallpapers/harbor-light.webp"
          alt="An illustrated harbor at sunset on the shared screen" />)
        : <ScreeningPlaceholder className="concept-stream-idle" iconSize={32} status="You left the call">
          <Button variant="primary" onClick={() => {
            setHasJoinedCall(true)
            if (onCallChange) onCallChange(true)
            setSharingTab(false)
          }}><PlayIcon size={16} />Rejoin call</Button>
        </ScreeningPlaceholder>}
        {browserController && <div className="concept-control-status">
          <Feedback as="span"><GamepadMinimalisticIcon size={13} />{browserController.name} has control</Feedback>
          <Button variant="ghost" onClick={() => setBrowserController(null)}>Take back</Button>
        </div>}
        {hasJoinedCall && <ScreeningActions className="concept-floating" iconSize={17} onLeave={leaveCall} chat={<>
          <IconTooltipButton className="concept-chat-trigger" ref={chatButton} aria-label="Chat"
            aria-expanded={isChatOpen} aria-controls={isChatOpen ? chatId : undefined} onClick={toggleChat}>
            <ChatIcon size={17} />{hasUnreadMessages && <i aria-hidden="true" />}
          </IconTooltipButton>
          {isChatOpen && renderChat()}
        </>} />}
      </div>
    </SplitPane>
  </section>
}
