import { useEffect, useState, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../../components/ui/button'
import { CallIcon } from './call-icon'
import { Icon, type IconName } from './icons'
import { tiles } from './icon-tiles'
import { aqua } from './styles'

export function Projector({ toolbar = false }: { toolbar?: boolean }) {
  const reel = `absolute size-[30%] rounded-full motion-safe:animate-[spin_1.35s_linear_infinite]
    [background:radial-gradient(circle,var(--hardware-reflection)_0_14%,transparent_18%),repeating-conic-gradient(var(--hardware-reflection)_0deg_30deg,var(--tomoshibi-bezel)_34deg_90deg)]
    [.aq-lobby[inert]_&]:[animation-play-state:paused]`
  return <span className={aqua.icon + ' relative'} data-art="projector" style={tiles.get('projector')} aria-hidden>
    <span className={reel + ' left-[12%] top-[24%]'} />
    <span className={reel + ' left-[47%] top-[16%] [animation-delay:-0.15s]'} />
    <span data-toolbar={toolbar} className="absolute left-[77%] top-[39%] h-[40%] w-[40%] data-[toolbar=true]:top-[12%] data-[toolbar=true]:h-[84%] data-[toolbar=true]:w-[95%] pointer-events-none
      motion-safe:animate-[aq-broadcast_1.6s_ease-in-out_infinite] [.aq-lobby[inert]_&]:[animation-play-state:paused]
      [filter:drop-shadow(0_0_var(--space-3)_var(--lounge-gold))]">
      <span className="absolute inset-0 [clip-path:polygon(0_30%,100%_0,100%_100%,0_70%)]
        [background:linear-gradient(90deg,var(--hardware-reflection),var(--lounge-gold)_36%,transparent)]" />
    </span>
  </span>
}

export function ActiveRoom({ name, status, icon, unread, ...props }: ComponentProps<typeof Button> & {
  name: string
  status?: string
  icon: IconName
  unread?: number
}) {
  const screening = status === 'screening'
  const state = screening ? 'Screening live' : status === 'call' ? 'Call in progress' : ''
  const hint = [state, unread && (unread + (unread === 1 ? ' new message' : ' new messages'))].filter(Boolean).join(' · ')
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const hide = () => setAnchor(null)
  useEffect(() => {
    if (!anchor) return
    const controller = new AbortController()
    const options = { signal: controller.signal, capture: true }
    window.addEventListener('scroll', hide, options)
    window.addEventListener('resize', hide, options)
    window.addEventListener('keydown', e => { if (e.key === 'Escape') hide() }, options)
    return () => controller.abort()
  }, [anchor])
  return <>
    <Button {...props} type="button" size="row" aria-label={name + ', ' + hint}
      onPointerEnter={e => { if (e.pointerType !== 'touch') setAnchor(e.currentTarget.getBoundingClientRect()) }}
      onFocus={e => { if (e.currentTarget.matches(':focus-visible')) setAnchor(e.currentTarget.getBoundingClientRect()) }}
      onPointerDown={hide} onPointerLeave={hide} onBlur={hide}>
      <span className={aqua.row}>
        {screening ? <Projector /> : status === 'call' ? <CallIcon /> : <Icon name={icon} />}
        <span className={aqua.label}>{name}</span>
        {!!unread && <span className={aqua.presence + ' text-(--tomoshibi-phosphor)!'} data-state="unread" aria-hidden />}
        {state && <span className={aqua.presence + (screening ? '' : ' text-(--signal-blue)!')} data-state={status} aria-hidden />}
      </span>
    </Button>
    {anchor && createPortal(<span role="tooltip"
      className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-full -mt-(--space-4)
        bg-(--tomoshibi-bezel) text-(--text-on-artwork) rounded-md shadow-md
        px-(--space-8) py-(--space-4) text-[length:var(--type-label)] leading-tight font-medium"
      style={{ left: anchor.left + anchor.width / 2, top: anchor.top }}>{hint}</span>, document.body)}
  </>
}
