import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Input } from '@ui-sdk/react/input'
import { createResizableController, Resizable, ResizableHandle, ResizablePanel } from '@ui-sdk/react/resizable'
import { IconTooltipButton } from '../../../shared/ui/icon-tooltip-button'
import { ChatRoundDotsIcon as ChatRoundDotsBoldIcon } from '@solar-icons/react/bold'
import {
  AddIcon, ChatRoundDotsIcon, CheckIcon, ClapperboardIcon,
  CloseIcon, GamepadMinimalisticIcon, MapArrowRightIcon, EndCallIcon, FullScreenIcon, LinkIcon, MaximizeIcon, MicrophoneIcon, MicrophoneOffIcon,
  MinimizeIcon, MinusIcon, MonitorIcon, PanelRightCloseIcon, PanelRightOpenIcon, PlayIcon, ScreenShareIcon,
  SoundwaveIcon, UsersGroupRoundedIcon, VideocameraIcon, VideocameraOffIcon,
} from '@solar-icons/react/linear'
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
].map(person => ({ ...person, portrait: '/assets/prototypes/room-layouts/' + person.id + '.webp' }))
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
  const CameraIcon = cameraEnabled ? VideocameraIcon : VideocameraOffIcon
  const MicIcon = microphoneEnabled ? MicrophoneIcon : MicrophoneOffIcon
  const SizeIcon = isFeatured ? MinimizeIcon : MaximizeIcon
  const CollapseIcon = isMinimized ? AddIcon : MinusIcon

  return <article className="room-concept-tile" aria-label={person.name} data-person={person.id}
    data-featured={isFeatured || undefined} data-minimized={isMinimized || undefined}
    data-speaking={isSpeaking || undefined}>
    {!isMinimized && (portrait
      ? <img src={portrait} alt="" draggable={false} onError={() => setFailedPortrait(portrait)} />
      : <span className="room-concept-avatar" aria-hidden="true">{person.initials}</span>)}
    <span className="room-concept-person">
      {person.name}
      {isSpeaking && <SoundwaveIcon aria-label="Speaking" size={14} />}
      {isLocalParticipant && !microphoneEnabled && <MicrophoneOffIcon aria-label="Microphone muted" size={13} />}
    </span>
    <div className="room-concept-tile-actions">
      {!isMinimized && onGiveBrowserControl && <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost"
        aria-label={'Give browser control to ' + person.name}
        onClick={onGiveBrowserControl}><GamepadMinimalisticIcon size={16} /></IconTooltipButton>}
      {!isMinimized && isLocalParticipant && <>
        <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" aria-label={microphoneEnabled ? 'Mute microphone' : 'Unmute microphone'} onClick={onToggleMicrophone}><MicIcon size={16} /></IconTooltipButton>
        <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'} onClick={onToggleCamera}><CameraIcon size={16} /></IconTooltipButton>
      </>}
      {!isMinimized && <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" aria-label={(isFeatured ? 'Reduce ' : 'Enlarge ') + person.name + ' video'}
        onClick={onToggleFeatured}><SizeIcon size={16} /></IconTooltipButton>}
      <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" aria-label={(isMinimized ? 'Restore ' : 'Minimize ') + person.name + ' video'}
        onClick={event => {
          const button = event.currentTarget
          onToggleMinimized()
          if (event.detail === 0) requestAnimationFrame(() => button.focus())
        }}><CollapseIcon size={16} /></IconTooltipButton>
    </div>
  </article>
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
  const [inviteCopied, setInviteCopied] = useState(false)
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

  useEffect(() => {
    if (!inviteCopied) return
    const timer = window.setTimeout(() => setInviteCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [inviteCopied])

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
      <header><h2>Room chat</h2><IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" aria-label="Close chat" onClick={toggleChat}><CloseIcon size={15} /></IconTooltipButton></header>
      <div className="concept-chat-log" role="log" ref={chatLog}>
        {messages.map(message => <div className="concept-message" data-own={message.authorId === 'you' || undefined} key={message.id}>
          <img className="concept-chat-avatar" src={'/assets/prototypes/room-layouts/' + message.authorId + '.webp'} alt="" />
          <div className="concept-message-content">
            <span>{message.author} <time>{message.time}</time></span>
            <p>{message.text}</p>
          </div>
        </div>)}
      </div>
      <form onSubmit={sendMessage}>
        <div className="concept-chat-composer">
          <Input ref={chatInput} value={messageDraft} onValueChange={setMessageDraft} maxLength={500} placeholder="Message the room…" aria-label="Message the room" />
          <IconTooltipButton type="submit" className="shiba-button shiba-icon-button concept-send" data-variant="primary" aria-label="Send message"
            disabled={!messageDraft.trim()} focusableWhenDisabled>
            <MapArrowRightIcon size={14} />
          </IconTooltipButton>
        </div>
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
    {windowDisplay !== 'open' && <Button className="shiba-button concept-reopen" data-variant="ghost" onClick={() => setWindowDisplay('open')}>
      {(windowDisplay === 'closed' ? 'Open ' : 'Restore ') + roomName}
    </Button>}
    {!screening && <header className="room-concept-titlebar">
      <div className="concept-identity">
        {!embedded && <div className="desk-lights concept-window-lights" aria-label="Window controls">
          <IconTooltipButton tooltipSide="bottom" aria-label="Close window" onClick={async () => {
            if (document.fullscreenElement === roomWindow.current) await document.exitFullscreen()
            leaveCall()
            setWindowDisplay('closed')
          }}><CloseIcon size={8} /></IconTooltipButton>
          <IconTooltipButton tooltipSide="bottom" aria-label="Minimize window" onClick={async () => {
            if (document.fullscreenElement === roomWindow.current) await document.exitFullscreen()
            setWindowDisplay('minimized')
          }}><MinusIcon size={8} /></IconTooltipButton>
          <IconTooltipButton tooltipSide="bottom"
            aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFullscreen}>
            {fullscreen ? <MinimizeIcon size={8} /> : <FullScreenIcon size={8} />}
          </IconTooltipButton>
        </div>}
        <ClapperboardIcon size={13} aria-hidden="true" /><h1>{roomName}</h1>
      </div>
      <div className="concept-window-actions">
        {hasJoinedCall && <>
          <IconTooltipButton className="shiba-button concept-share" data-variant="ghost" tooltipClassName="concept-share-tooltip" tooltipSide="bottom" aria-label={shareLabel}
            aria-pressed={isSharingTab} onClick={() => setSharingTab(!isSharingTab)}>
            <ScreenShareIcon size={13} /><span>{shareLabel}</span>
          </IconTooltipButton>
          <IconTooltipButton tooltipSide="bottom" className="shiba-button shiba-icon-button" data-variant="ghost"
            aria-label={videosHidden ? 'Restore all videos' : 'Minimize all videos'} aria-controls={hasRoster ? rosterId : undefined}
            aria-pressed={videosHidden} onClick={() => {
              if (videosHidden) rosterLayout.expand(rosterId)
              else rosterLayout.collapse(rosterId)
            }}>
            {videosHidden ? <PanelRightOpenIcon size={13} /> : <PanelRightCloseIcon size={13} />}
          </IconTooltipButton>
        </>}
        <IconTooltipButton className="shiba-button concept-invite" data-variant="ghost" tooltipClassName="concept-invite-tooltip" tooltipSide="bottom" aria-label={inviteCopied ? 'Copied' : 'Copy invite code'} onClick={async () => {
          await navigator.clipboard.writeText(roomName.toUpperCase().replaceAll(' ', '-'))
          setInviteCopied(true)
        }}>{inviteCopied ? <CheckIcon size={13} /> : <LinkIcon size={13} />}<span>{inviteCopied ? 'Copied' : 'Copy invite code'}</span></IconTooltipButton>
      </div>
    </header>}
    <Resizable className="room-concept-layout" controller={rosterLayout}
      onLayoutChange={layout => { if (layout.length === 2) setVideosHidden(layout[1] === 0) }}>
      <ResizablePanel className="room-concept-stream-pane" minSize={hasJoinedCall ? 16 : undefined}>
        <div className="room-concept-stage" data-remote-controlled={Boolean(browserController) || undefined}>
          {hasJoinedCall ? (screening ? screening.media : <img className="room-concept-stream" src="/assets/wallpapers/harbor-light.webp"
            alt="An illustrated harbor at sunset on the shared screen" />)
          : <div className="concept-stream-idle">
            <MonitorIcon size={32} /><p>You left the call</p>
            <Button className="shiba-button" data-variant="primary" onClick={() => {
              setHasJoinedCall(true)
              if (onCallChange) onCallChange(true)
              setSharingTab(false)
            }}><PlayIcon size={16} />Rejoin call</Button>
          </div>}
          {browserController && <div className="concept-control-status">
            <span role="status"><GamepadMinimalisticIcon size={13} />{browserController.name} has control</span>
            <Button className="shiba-button" data-variant="ghost" onClick={() => setBrowserController(null)}>Take back</Button>
          </div>}
          {hasJoinedCall && <div className="concept-floating">
            <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" data-tone="danger" aria-label="Leave call" onClick={leaveCall}><EndCallIcon size={17} /></IconTooltipButton>
            <IconTooltipButton className="shiba-button shiba-icon-button concept-chat-trigger" data-variant="ghost" ref={chatButton} aria-label="Chat"
              aria-expanded={isChatOpen} aria-controls={isChatOpen ? chatId : undefined} onClick={toggleChat}>
              <ChatIcon size={17} />{hasUnreadMessages && <i aria-hidden="true" />}
            </IconTooltipButton>
            {isChatOpen && renderChat()}
          </div>}
        </div>
      </ResizablePanel>
      {hasJoinedCall && <>
        <ResizableHandle className="room-concept-divider" aria-label="Resize participant videos" onKeyDown={event => event.stopPropagation()}><span /></ResizableHandle>
        <ResizablePanel id={rosterId} className="room-concept-roster-pane" defaultSize={`${defaultRosterWidth}px`} minSize="216px" maxSize="480px" collapsible>
          <aside className="room-concept-roster" aria-label="Participants">
            <div ref={videoList} className="concept-video-grid" data-few-videos={hasFewVisibleVideos || undefined}
              style={{ '--concept-video-height-multiplier': videoHeightMultiplier } as CSSProperties}
              tabIndex={0} role="region" aria-label="Participant videos"
              onKeyDown={event => { if (event.key.startsWith('Arrow')) event.stopPropagation() }}>
              <h2><UsersGroupRoundedIcon size={18} />People <span>{participants.length}</span></h2>
              {orderedParticipants.map(person => <CameraTile key={person.id} person={person}
                isFeatured={featuredParticipantId === person.id} isMinimized={minimizedParticipantIds.includes(person.id)}
                cameraEnabled={person.id !== 'you' || cameraEnabled}
                onGiveBrowserControl={person.id !== 'you' && !browserController ? () => setBrowserController(person) : undefined}
                microphoneEnabled={microphoneEnabled} onToggleMicrophone={() => setMicrophoneEnabled(!microphoneEnabled)} onToggleCamera={() => setCameraEnabled(!cameraEnabled)}
                onToggleFeatured={() => toggleFeatured(person.id)}
                onToggleMinimized={() => setMinimizedParticipantIds(previous => previous.includes(person.id) ? previous.filter(id => id !== person.id) : [...previous, person.id])} />)}
            </div>
          </aside>
        </ResizablePanel>
      </>}
    </Resizable>
  </section>
}
