import { ActiveRoom, Projector } from './active-room'
import { Transmission, type ScreeningHost } from './transmission'
import { Gradient } from '../../../shared/gradient'
import type { RoomStatus } from '../../../features/rooms/room-contracts'
import { aqua } from './styles'
import { animateOrbit, orbit } from './orbit'
import { observeSize } from '../../../lib/observe-size'
import { memo, useEffect, useLayoutEffect, useRef, useSyncExternalStore, useId, useState, type ComponentProps, type ReactNode, type Ref } from 'react'
import { AltArrowDownIcon, StopIcon } from '@solar-icons/react/linear'
import { matrixDot, matrixPath } from '../../../components/ui/matrix-path'
import { GlyphScreen } from '../../../components/ui/glyph-screen'
import { GlyphText } from '../../../components/ui/glyph-text'
import { AnalogButton } from '../../../components/ui/analog-button'
import { Key } from '../../../components/ui/aqua-key'
import { Button } from '../../../components/ui/button'
import { ConversationIcon, Icon, Computer, type IconName } from './icons'
import displacement from './crt-displacement.png?inline'

export { Key }

export const compactField = { touchLabel: true, className: 'tomoshibi-input', 'data-density': 'compact' }
export const searchField = { ...compactField, 'data-field-size': 'search' }

export function Action(props: ComponentProps<typeof Button>) {
  return <Button type="button" {...props} size="row" />
}

const orbitPaths = orbit.map(({ x, y }) => matrixDot(x, y))

const planet = Array.from({ length: 7 }, (_, radius) => {
  const cells = Array(29).fill(0)
  for (let x = -radius; x <= radius; x++) {
    const y = Math.round(Math.sqrt(radius ** 2 - x ** 2))
    for (const side of [-1, 1]) {
      cells[14 + x] |= 1 << (8 + side * y)
      cells[14 + side * y] |= 1 << (8 + x)
    }
  }
  return matrixPath(cells, 17)
})

const orbitMotion = '(pointer: fine) and (prefers-reduced-motion: no-preference)'
function observeMotion(update: () => void) {
  const media = matchMedia(orbitMotion)
  media.addEventListener('change', update)
  return () => media.removeEventListener('change', update)
}

export const LoungeBadge = memo(function LoungeBadge({ host }: { host?: ScreeningHost }) {
  const motion = useSyncExternalStore(observeMotion, () => matchMedia(orbitMotion).matches, () => true)
  const id = useId()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [fallback, setFallback] = useState(false)
  useEffect(() => {
    if (!canvas.current) return
    const context = canvas.current.getContext('2d')
    if (!context) return setFallback(true)
    return animateOrbit(context)
  }, [motion, !!host])
  return (
    <div className={aqua.display} role="status" title={host && host.name + ' is screening'}>
      {host && <span className="sr-only">{host.name} is screening</span>}
      <GlyphScreen size="lounge" density="fine" grid={false} reflection={false}>
        <div className={aqua.phosphor} style={{ filter: `url(#${id}-curve)` }}>
          {host ? <Transmission host={host} /> : <>
            <div className="aq-matrix" aria-hidden>
              <svg className="absolute inset-0 size-full" viewBox="0 0 31 17" stroke="currentColor" strokeLinecap="round" strokeWidth=".84">
                {planet.map((d, i) => <path key={d} d={d} className={i === 6 ? aqua.planet : aqua.seed}
                  style={{ animationDelay: i * 100 + 'ms' }} />)}
                {!motion ? <path d={orbitPaths.join('')} className={aqua.orbit} /> : fallback && orbitPaths.map((d, i) => (
                  <path key={d} d={d} className={aqua.orbit} style={{ animationDelay: 0.6 + i / orbit.length * 4 + 's' }} />
                ))}
                <path className={aqua.star} transform="translate(26 0)" d={matrixPath([4, 4, 31, 4, 4])} />
              </svg>
              {motion && !fallback && <canvas className="aq-orbit absolute inset-0 size-full object-contain" ref={canvas} width={248} height={136} />}
            </div>
            <GlyphText>TOMOSHIBI</GlyphText>
          </>}
        </div>
        <svg className={aqua.glass} viewBox="0 0 150 112" preserveAspectRatio="none" aria-hidden>
          <defs>
            <filter id={`${id}-curve`} primitiveUnits="objectBoundingBox" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feImage href={displacement} width="1" height="1" preserveAspectRatio="none" result="map" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale="0.4" xChannelSelector="R" yChannelSelector="G" />
              <feGaussianBlur stdDeviation=".0016" />
            </filter>
            <Gradient id={`${id}-shine`} gradientUnits="userSpaceOnUse" x1="8" y1="32" x2="62" y2="0" stops={[
              [0, 'var(--tomoshibi-reflection)', 0], [.31, 'var(--hardware-reflection)'],
              [.45, 'var(--hardware-reflection)'], [1, 'var(--tomoshibi-reflection)', 0],
            ]} />
          </defs>
          <path d="M75 1 C146 1 149 1 149 56 S146 111 75 111 S1 111 1 56 S4 1 75 1Z"
            stroke="var(--tomoshibi-reflection)" strokeWidth=".5" fill="none" opacity=".7" />
          <g fill={`url(#${id}-shine)`} style={{ filter: 'blur(.55px)' }}>
            <path d="M8 36 Q9 16 17 12 Q30 4 74 3 L70 9 Q16 12 8 36Z" />
            <path opacity=".72" d="M8 38 Q15 13 69 9 L64 16 Q24 18 8 42Z" />
          </g>
          <path fill="var(--hardware-reflection)" d="M4 54 Q3 30 8 19 Q5 29 4 54 M146 51 Q146 32 142 24 Q145 34 146 51 M24 6 Q41 1 72 2 Q41 2 24 6 M53 110 Q75 111 97 110 Q75 112 53 110" />
        </svg>
      </GlyphScreen>
    </div>
  )
})
const tools = { 'New Chat': 'write', Friends: 'friends', Rooms: 'rooms', Invites: 'mail' } as const
export type Tool = keyof typeof tools
type ToolbarProps = {
  host?: ScreeningHost
  count: number; current?: string; open: (name: Tool) => void
  screen: () => void; directLabel?: string; showInvites?: boolean; inCall?: boolean; status?: RoomStatus; busy?: boolean
}

export function Toolbar({ host, count, current, open, screen, directLabel, showInvites, inCall, status = 'idle', busy }: ToolbarProps) {
  const label = directLabel || (showInvites ? 'View Invites' : busy ? 'Please wait…' : inCall ? 'Start Browser'
    : status === 'unavailable' ? 'Retry Status'
    : status === 'call' ? 'Join Call'
    : status === 'screening' ? 'Join Screening' : 'Start Screening')
  const joining = !directLabel && !showInvites && !inCall && status === 'screening'
  return <header className={aqua.bar + ' shiba-faceplate'}>
    <LoungeBadge host={joining ? host : undefined} />
    {(Object.keys(tools) as Tool[]).map(name => {
      const invites = name === 'Invites' ? count : 0
      return <Action key={name} aria-label={invites ? name + ' (' + invites + ')' : name}
        aria-pressed={name === current} onClick={() => open(name)}>
        <span className={aqua.tool}>
          <Icon name={tools[name]} />
          {name === 'New Chat' ? <span>New<span className="aq-long"> Chat</span></span> : name}
          {invites > 0 && <b className={aqua.badge}>{invites > 99 ? '99+' : invites}</b>}
        </span>
      </Action>
    })}
    <div className={aqua.start}>
      {joining ? <Projector toolbar /> : <Icon name="projector" />}
      <Key size="screening" primary disabled={busy} onClick={screen}>{label}</Key>
    </div>
  </header>
}

export function RailButton({ ref, compact, ...props }: Pick<ComponentProps<typeof AnalogButton>,
  'pressed' | 'onClick' | 'label' | 'children' | 'tone' | 'aria-expanded'> & { ref?: Ref<HTMLDivElement>; compact?: boolean }) {
  return <div ref={ref} data-window-variant="hibari">
    <AnalogButton size={props['aria-expanded'] !== undefined ? 'rail-menu' : props.tone === 'danger' && !compact ? 'rail-wide' : 'rail'} light="amber" {...props} />
  </div>
}

export function BrowserStop({ stop }: { stop: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    const unit = ref.current && ref.current.closest('.aq-unit')
    if (unit) return observeSize(([entry]) => setCompact(entry.contentRect.width < 376), unit)
  }, [])
  return <RailButton ref={ref} compact={compact} tone="danger" label="Stop Browser" onClick={stop}>
    {compact ? <StopIcon size={18} /> : 'Stop Browser'}
  </RailButton>
}

type PanelProps = { title: string; folder?: ReactNode; children: ReactNode; center?: boolean; selection?: object }

export function Panel({ title, folder, children, center = false, selection }: PanelProps) {
  const [expanded, set] = useState(true)
  useEffect(() => set(true), [selection])
  const Container = folder ? 'div' : 'section'
  return <Container className={folder ? aqua.folder : aqua.panel + ' shiba-faceplate'}
    data-center={folder ? undefined : center} data-folded={folder ? undefined : !expanded}>
    <Action aria-label={folder ? 'Toggle ' + title : undefined} aria-expanded={expanded} onClick={() => set(!expanded)}>
      <span className={folder ? aqua.row : aqua.heading}>
        <AltArrowDownIcon className={aqua.chevron} aria-hidden />
        {folder}
        <span className="truncate" title={title}>{title}</span>
      </span>
    </Action>
    <div className={folder ? aqua.fold : aqua.content} inert={!expanded}>{children}</div>
  </Container>
}

type RowData = { unread?: number; name: string; icon: IconName; status?: RoomStatus }

export function Row({ name, icon, status, unread, active = false, click, optionId }: RowData & {
  active?: boolean; click: () => void; optionId?: string
}) {
  const state = optionId === undefined ? { 'aria-pressed': active } : {
    id: optionId, role: 'option', 'aria-selected': active, tabIndex: -1,
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
  }
  if (unread || status === 'screening' || status === 'call') {
    return <ActiveRoom name={name} icon={icon} unread={unread} status={status} onClick={click} {...state} />
  }
  return <Action onClick={click} {...state}>
    <span className={aqua.row + (optionId === undefined ? '' : ' pointer-coarse:[&&]:min-h-(--toolbar-touch-height)')}>
      <Icon name={icon} />
      <span className={aqua.label} title={name}>{name}</span>
    </span>
  </Action>
}

type Entry = RowData & { id: string; self?: boolean; friend?: boolean }
export type ListProps = {
  entries: Entry[]
  selected?: string
  choose: (id: string) => void
}

export function Rows({ entries, selected, choose }: ListProps) {
  return entries.map(({ id, ...row }) =>
    <Row key={id} {...row} active={selected === id} click={() => choose(id)} />)
}

export function Folder({ title, ...list }: ListProps & { title: 'Rooms' | 'Direct' }) {
  return <Panel folder={<ConversationIcon rooms={title === 'Rooms'} />} title={title}><div><Rows {...list} /></div></Panel>
}

export type Request = RowData & { id: string }
export function Requests({ items, open }: { items: readonly Request[]; open: (r: Request) => void }) {
  if (!items.length) return <div className={aqua.empty}>No pending requests</div>
  return (
    <div className={aqua.list}>
      {items.map((r) => <Row key={r.id} name={r.name + ' · Friend'} icon={r.icon} click={() => open(r)} />)}
    </div>
  )
}
export function Members({ members, show, invite, message }: {
  members: Entry[]
  invite: boolean
  show: (page: 'Invite' | 'My icon' | { kind: 'info'; id: string }) => void
  message: (key: string) => void
}) {
  const [chosen, set] = useState('')
  const person = members.find(row => row.id === chosen) ?? members[0]
  const info = () => show({ kind: 'info', id: person.id })
  return <div className={aqua.members}>
    <div className={aqua.list}>
      <Rows entries={members} selected={person && person.id} choose={set} />
    </div>
    {person && <div className={aqua.actions}>
      {invite && <Key size="compact" onClick={() => show('Invite')}>Invite…</Key>}
      <Key size="compact" onClick={info}>Info…</Key>
      {person.self ? <Key size="compact" onClick={() => show('My icon')}>My icon</Key>
        : person.friend ? <Key size="compact" onClick={() => message('direct:' + person.id)}>Message</Key>
        : null}
    </div>}
  </div>
}
export function Screening({ viewers, status }: { viewers?: number; status?: RoomStatus }) {
  return (
    <div className={aqua.idle}>
      <Computer />
      {status === 'unavailable' ? 'Status unavailable'
        : status === 'call' ? (viewers ? viewers + ' in call' : 'Call active')
        : viewers ? viewers + ' watching' : 'No screening active'}
    </div>
  )
}
