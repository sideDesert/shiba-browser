import { useId, useRef, type ReactNode } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon, ChatRoundDotsIcon, ClapperboardIcon } from '@solar-icons/react/linear'
import { ChatPane } from './chat/chat-pane'
import { useRoomChat, type RoomChat } from './chat/room-chat'
import type { LiveRoom } from './live-api'
import { LiveBrowserPane } from './media/browser-pane'
import { IconTooltipButton } from '../../shared/ui/icon-tooltip-button'

type RoomViewProps = { room: LiveRoom | null; open: boolean; setOpen: (open: boolean) => void }

export function RoomView({ room, open, setOpen, chat, browser }: RoomViewProps & { chat: RoomChat; browser: ReactNode }) {
  const drawerId = useId()
  const chatButton = useRef<HTMLButtonElement>(null)
  return <section className="room-lab min-w-0 [background:var(--workbench)] [&_.theater-controls>[data-slot='button']]:inline-flex
        [&_.theater-controls>[data-slot='button']]:items-center
        [&_.theater-controls>[data-slot='button']]:justify-center
        [&_.theater-controls>[data-slot='button']]:gap-[7px]
        [&_.theater-controls>[data-slot='button']]:min-h-[32px]
        [&_.theater-controls>[data-slot='button']]:[background:var(--workbench)]
        [&_.theater-controls>[data-slot='button']]:[color:var(--text)]
        [&_.theater-controls>[data-slot='button']]:[border:1px_solid_var(--rim)]
        [&_.theater-controls>[data-slot='button']]:rounded-[var(--room-radius)]
        [&_.theater-controls>[data-slot='button']]:p-[5px_10px]
        [&_.theater-controls>[data-slot='button']]:text-[13px]
        [&_.theater-controls>[data-slot='button']]:cursor-pointer" aria-label="Screening Room">
    <header className="room-titlebar flex items-center justify-between p-[12px_17px] gap-[10px] flex-wrap
        [border-bottom:1px_solid_var(--rim)]">
      <div className="room-identity flex items-center gap-[9px] min-w-0 [&_h1]:[overflow-wrap:anywhere] [&_h1]:text-[18px]
        [&_h1]:font-[650] [&_h1]:tracking-[-.035em]">
        <ClapperboardIcon size={24} aria-hidden="true" /><h1>{room ? room.name : 'Film Club'}</h1>
      </div>
      <Link to="/" className="room-back inline-flex items-center justify-center gap-[7px] min-h-[32px] [background:var(--workbench)]
        [color:var(--text)] [border:1px_solid_var(--rim)] rounded-[var(--room-radius)] p-[5px_10px] text-[13px]
        cursor-pointer">{room && <ArrowLeftIcon size={15} aria-hidden="true" />}
        {room ? 'Change room' : 'Open live rooms'}</Link>
    </header>
    {room && <div className="room-invite flex items-center p-[5px_17px] gap-2 text-[12px] [color:var(--muted)] [&_code]:select-all
        [&_code]:[color:var(--text)]">Invite code <code>{room.inviteCode}</code></div>}
    <div className="room-layout room-theater min-w-0 p-3 [background:var(--raised)] grid gap-[10px]
        h-[clamp(460px,_calc(100dvh_-_240px),_780px)] [@media(max-width:740px)]:p-[6px]
        [@media(max-width:740px)]:gap-[6px] relative grid-rows-[minmax(0,_1fr)_auto] [&_.room-chat-slot]:absolute
        [&_.room-chat-slot]:inset-[20px_20px_60px_auto] [&_.room-chat-slot]:w-[min(320px,_calc(100%_-_40px))]
        [&_.room-chat-slot]:[box-shadow:0_8px_24px_#23142133]">
      <div className="room-screen min-w-0 min-h-0">{browser}</div>
      <div className="theater-controls flex justify-end">
        <Button ref={chatButton} aria-expanded={open} aria-controls={drawerId} onClick={() => setOpen(!open)}>
          <ChatRoundDotsIcon size={17} aria-hidden="true" />{open ? 'Hide chat' : 'Show chat'}
        </Button>
      </div>
      <div id={drawerId} hidden={!open} className="room-chat-slot min-w-0 min-h-0 overflow-hidden [background:var(--workbench)] [border:1px_solid_var(--rim)]
        rounded-[var(--room-radius)]" onKeyDown={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          setOpen(false)
          if (chatButton.current) chatButton.current.focus()
        }
      }}>{open && <ChatPane chat={chat} />}</div>
    </div>
  </section>
}

export function ScreeningRoom({ room, open, setOpen }: RoomViewProps & { room: LiveRoom }) {
  const chat = useRoomChat(room.id)
  const chatId = useId()
  const chatButton = useRef<HTMLButtonElement>(null)

  function closeChat() {
    setOpen(false)
    if (chatButton.current) chatButton.current.focus()
  }

  return <section className="live-screening" aria-label="Screening Room">
    <LiveBrowserPane roomId={room.id} canStartCall={room.role !== 'member'} canStartBrowser={room.role === 'master'}
      chat={<>
        <IconTooltipButton ref={chatButton} className="stream-icon screening-chat-button" aria-label={open ? 'Hide chat' : 'Show chat'}
          aria-expanded={open} aria-controls={chatId} onClick={() => open ? closeChat() : setOpen(true)}>
          <ChatRoundDotsIcon size={17} aria-hidden="true" />
        </IconTooltipButton>
        <div id={chatId} className="screening-chat" hidden={!open} onKeyDown={event => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
          event.stopPropagation()
          closeChat()
        }}>{open && <ChatPane chat={chat} />}</div>
      </>} />
  </section>
}
