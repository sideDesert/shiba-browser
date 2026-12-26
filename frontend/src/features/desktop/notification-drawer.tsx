import { useEffect, useState, useSyncExternalStore } from 'react'
import { focusManager, useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { toast } from '../../components/ui/toast'
import { Button } from '../../components/ui/button'
import { GlyphText } from '../../components/ui/glyph-text'
import { matrixPath } from '../../components/ui/matrix-path'
import { useHardwareSound } from '../../shared/audio/use-sound'
import type { DisplayNotice, NoticeAction, NoticeActions, NoticePanel } from './use-notifications'
import { endpoint, page as panelSchema, panelQuery } from './notice-feed'
import { usePush } from './use-push'

function pulse(...pitches: number[]) {
  return { voice: 'pulse', pitches } as const
}

const sounds = {
  select: pulse(740),
  read: pulse(554, 415),
  unread: pulse(415, 554),
  open: pulse(554, 740),
  confirm: pulse(587, 880),
  decline: pulse(587, 392),
  dismiss: pulse(440, 294),
  undo: pulse(294, 440),
}


type NoticeState = { read?: boolean; outcome?: 'pending' | 'error' | { result: string } }

export function LiveNotificationDrawer({ panel, open, actions }: { panel: NoticePanel; open: boolean; actions?: NoticeActions }) {
  const visible = useSyncExternalStore(focusManager.subscribe, () => open && focusManager.isFocused(), () => false)
  const push = usePush(visible && !!actions)
  const page = useQuery({
    ...panelQuery(panel.userId, panel.feed, visible),
    queryFn: ({ signal }) => api.get(endpoint + '?panel=1', panelSchema, { signal }),
  })
  const items = panel.feed.total && page.data ? page.data.map(panel.display) : []
  const retry = panel.retry ?? (panel.feed.total && page.isError ? page.refetch : undefined)
  return <NotificationDrawer items={items} actions={actions && { ...actions, push }}
    loading={panel.loading || (panel.feed.total > 0 && page.isPending)} retry={retry} />
}

export function NotificationDrawer({ items, actions, loading, retry }: {
  items: DisplayNotice[]; actions?: NoticeActions; loading?: boolean; retry?: () => void
}) {
  const push = actions && actions.push
  const [showInstall, setShowInstall] = useState(false)
  const [instructions, setInstructions] = useState(false)
  useEffect(() => {
    const ios = ['iPhone', 'iPad', 'iPod'].some(device => navigator.userAgent.includes(device)) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    setShowInstall(ios && !('standalone' in navigator && navigator.standalone) &&
      !window.matchMedia('(display-mode: standalone)').matches)
  }, [])
  const [selection, select] = useState('')
  const [dismissed, setDismissed] = useState<{ id: string; batch?: string }[]>([])
  const [operation, setOperation] = useState<'idle' | 'dismissing' | 'restoring'>('idle')
  const changing = operation !== 'idle'
  const [states, setStates] = useState(() => new Map<string, NoticeState>())
  function update(id: string, patch: NoticeState) {
    setStates(prev => new Map(prev).set(id, { ...prev.get(id), ...patch }))
  }
  const read = (id: string) => (states.get(id) ?? {}).read === true
  const play = useHardwareSound()
  const hidden = new Set(dismissed.map(entry => entry.id))
  const visible = items.filter(item => !hidden.has(item.id))
  const current = visible.find(item => item.id === selection) ?? visible[0]
  const unread = visible.filter(item => !read(item.id)).length

  const { read: seen, outcome } = (current && states.get(current.id)) ?? {}
  const pending = outcome === 'pending'

  async function execute(id: string, action: NoticeAction) {
    if (pending) return
    play(action.id === 'decline' ? sounds.decline : action.id === 'open' ? sounds.open : sounds.confirm)
    update(id, { outcome: 'pending' })
    try {
      await action.run()
      const result = action.resolvedLabel
      update(id, { read: true, outcome: result ? { result } : undefined })
    } catch {
      update(id, { outcome: 'error' })
    }
  }

  async function change(item?: DisplayNotice) {
    if (changing) return
    setOperation(item ? 'dismissing' : 'restoring')
    try {
      if (item) {
        play(sounds.dismiss)
        const batch = actions && await actions.dismiss(item)
        setDismissed(previous => [...previous, { id: item.id, batch }])
      } else {
        play(sounds.undo)
        const last = dismissed[dismissed.length - 1]
        if (actions && last.batch) await actions.undo(last.batch)
        select(last.id)
        setDismissed(previous => previous.slice(0, -1))
      }
    } catch {
      toast.error('Couldn’t update notifications. Try again.')
    } finally {
      setOperation('idle')
    }
  }

  return <div className={`
    notification-drawer h-full grid gap-(--space-16) grid-cols-[200px_minmax(230px,1fr)_minmax(0,2fr)]
    items-stretch min-h-[140px] [&>[role=status]]:[grid-column:2_/_-1] [&>[role=status]]:self-center
    [&>[role=status]]:text-center max-[880.01px]:grid-cols-[minmax(220px,1fr)_1.5fr]
    max-[880.01px]:[&>[role=status]]:col-span-full max-[630.01px]:grid-cols-1
  `}>
    <div className={`
      notice-summary instrument-divider pr-(--space-16) flex flex-col items-start justify-center
      gap-(--space-12) max-[880.01px]:col-span-full max-[880.01px]:flex-row max-[880.01px]:items-center
      max-[880.01px]:flex-wrap max-[880.01px]:border-0 max-[880.01px]:pr-0
    `}>
      <GlyphText emphasis="peak">NOTIFICATIONS</GlyphText>
      <GlyphText>{unread + ' UNREAD'}</GlyphText>
      {showInstall ? <Button size="display" aria-label="Install Shiba"
        aria-expanded={instructions} onClick={() => setInstructions(!instructions)}>
        <GlyphText emphasis="peak">INSTALL SHIBA</GlyphText>
      </Button> : push && <Button size="display" aria-label="Browser alerts" aria-pressed={push.enabled}
        disabled={push.busy} onClick={push.toggle}>
        <GlyphText>{push.enabled ? 'ALERTS ON' : 'ALERTS OFF'}</GlyphText>
      </Button>}
      {dismissed.length > 0 && <Button size="display" disabled={changing} onClick={() => void change()}>
        <GlyphText>UNDO</GlyphText>
      </Button>}
    </div>
    {instructions ? <ol className="col-start-2 -col-end-1 max-[880.01px]:col-span-full grid gap-(--space-8) list-decimal list-inside text-left">
      <li>Tap <strong>Share</strong> in your browser.</li>
      <li>Scroll down and tap <strong>Add to Home Screen</strong>. If it’s missing in Safari, tap <strong>Edit Actions</strong>.</li>
      <li>Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li>
      <li>For alerts, open Shiba from your Home Screen, tap the bell, then tap <strong>Alerts Off</strong> and allow notifications.</li>
    </ol> : current ? <>
      <div className={`
        notice-list instrument-divider pr-(--space-16) grid content-center-safe max-h-[180px] overflow-auto
        [scrollbar-width:none] [&_svg]:signal-glow max-[630.01px]:border-r-0 max-[630.01px]:pr-0
      `}>
        {visible.map(item => <Button key={item.id} size="display"
          aria-pressed={item === current} onClick={() => {
            play(sounds.select)
            select(item.id)
            if (!read(item.id)) update(item.id, { read: true })
          }}>
          <svg width="18" height="14" viewBox="0 0 9 7" aria-hidden="true">
            <path d={matrixPath(item.symbol)} stroke="currentColor" strokeWidth=".9" strokeLinecap="round" />
          </svg>
          <GlyphText>{item.sender}</GlyphText>
          <span className="notice-time ml-auto"><GlyphText>{item.time}</GlyphText></span>
          <span className="notice-lamp indicator size-(--space-6)" data-lit={!read(item.id)} aria-label={read(item.id) ? 'Read' : 'Unread'} />
        </Button>)}
      </div>
      <div className={`
        notice-detail flex flex-col items-start justify-between gap-(--space-12)
        max-[630.01px]:[border-top:1px_dashed_var(--screen-dormant)] max-[630.01px]:pt-(--space-12)
      `}>
        <div aria-live="polite">
          <GlyphText emphasis="peak">{current.subject}</GlyphText>
          <span className="sr-only">{current.body}</span>
          <div className="notice-body flex flex-wrap gap-(--space-8) mt-(--space-12)" aria-hidden="true">{current.body.split(' ').map((word, i) =>
            <GlyphText key={i}>{word}</GlyphText>)}</div>
        </div>
        <div className="notice-actions flex flex-wrap gap-(--space-8) items-center gap-y-0">
          {typeof outcome === 'object'
            ? <span role="status"><GlyphText emphasis="peak">{outcome.result}</GlyphText></span>
            : <div className="notice-commands flex flex-wrap gap-(--space-8) items-center" aria-busy={pending}>
              {current.actions.map(action =>
                <Button key={action.id} size="display" disabled={pending}
                  onClick={() => execute(current.id, action)}>
                  <GlyphText emphasis="peak">{action.label}</GlyphText>
                </Button>)}
              {pending && <span role="status"><GlyphText>...</GlyphText></span>}
              {outcome === 'error' && <span role="alert"><GlyphText>FAILED / RETRY</GlyphText></span>}
            </div>}
          <div className="notice-commands flex flex-wrap gap-(--space-8) items-center">
            <Button size="display" onClick={() => {
              play(seen ? sounds.unread : sounds.read)
              update(current.id, { read: !seen })
            }}><GlyphText>{seen ? 'MARK UNREAD' : 'MARK READ'}</GlyphText></Button>
            <Button size="display" disabled={changing || pending} onClick={() => void change(current)}><GlyphText>DISMISS</GlyphText></Button>
          </div>
        </div>
      </div>
    </> : retry ? <div role="status"><Button size="display" onClick={() => retry()}><GlyphText>RETRY NOTIFICATIONS</GlyphText></Button></div>
      : <div role="status"><GlyphText>{loading ? 'LOADING' : 'ALL CLEAR'}</GlyphText></div>}
  </div>
}
