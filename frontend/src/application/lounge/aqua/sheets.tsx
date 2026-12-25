import { startTransition, useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { AltArrowRightIcon } from '@solar-icons/react/linear'
import { Dialog, DialogContent, DialogTitle } from '../../../components/ui/dialog'
import { Input } from '../../../components/ui/input'
import { Action, Key, searchField } from './parts'
import { Icon, type IconName } from './icons'
import { aqua } from './styles'

type Search = (matches: (name: string) => boolean, searching: boolean) => ReactNode

export function PrepareSheet({ opened }: { opened: boolean }) {
  const [phase, setPhase] = useState<'waiting' | 'preparing' | 'done'>('waiting')
  useEffect(() => {
    if (phase === 'done') return
    if (opened || phase === 'preparing') return setPhase('done')
    const timer = setTimeout(() => startTransition(() => setPhase('preparing')), 100)
    return () => clearTimeout(timer)
  }, [opened, phase])
  if (phase !== 'preparing' || opened) return null
  return <div hidden inert>
    <Dialog open={false} modal="trap-focus">
      <DialogContent inline keepMounted />
    </Dialog>
  </div>
}

export function Sheet({ title, close, back, children }: {
  title: string; close: () => void; back?: () => void; children: ReactNode | Search
}) {
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const search = title === 'New Chat' ? 'Search friends and rooms' : 'Search ' + title.toLowerCase()
  return <Dialog open modal="trap-focus" closeOnOutsidePress={false} onOpenChange={open => { if (!open) close() }}>
    <div className={aqua.shade} onClick={event => { if (event.target === event.currentTarget) close() }}>
      <DialogContent inline className={aqua.sheet + ' shiba-faceplate'} initialFocus="content">
        <DialogTitle className={aqua.heading}><span className="truncate">{title}</span></DialogTitle>
        <div className={aqua.list + ' aq-sheet-body'}>
          {typeof children === 'function' ? <>
            <SheetSearch label={search} value={query} change={setQuery} />
            {children(name => name.toLowerCase().includes(term), Boolean(term))}
          </> : children}
        </div>
        <SheetActions>
          {back && <Key onClick={back}>Back</Key>}
          <Key onClick={close}>Done</Key>
        </SheetActions>
      </DialogContent>
    </div>
  </Dialog>
}

export function SheetSearch({ label, value, change, placeholder }: {
  label: string; value: string; change: (value: string) => void; placeholder?: string
}) {
  return <Input {...searchField} aria-label={label} placeholder={placeholder ?? label + '…'} value={value} onValueChange={change} />
}

export function SheetSection({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return <section className="grid min-w-0 gap-(--space-em-45) not-first:border-t not-first:border-(--rim) not-first:pt-(--space-em-75)">
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="font-bold">{title}</h3>
      {detail && <span className={aqua.caption}>{detail}</span>}
    </div>
    {children}
  </section>
}

export function SheetActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-center gap-(--space-em-50)">{children}</div>
}

export function SheetLink({ icon, children, open }: { icon: IconName; children: string; open: () => void }) {
  return <Action onClick={open}>
    <span className={aqua.row}>
      <Icon name={icon} /><span className="min-w-0 flex-1 truncate">{children}</span>
      <AltArrowRightIcon aria-hidden className="text-(--lounge-muted)" />
    </span>
  </Action>
}

export function SheetEmpty({ icon, children, hint }: { icon: IconName; children: string; hint?: string }) {
  return <div role="status" className="grid justify-items-center gap-(--space-em-35) py-(--space-em-75) text-center">
    <Icon name={icon} />
    <strong>{children}</strong>
    {hint && <p className={aqua.caption}>{hint}</p>}
  </div>
}

export function DangerAction(props: ComponentProps<typeof Key>) {
  return <Key {...props} size="compact" tone="danger" />
}

export function SheetConfirm({ children, label, busy, cancel, confirm, standalone }: {
  children: ReactNode; label: string; standalone?: boolean; busy: boolean; cancel: () => void; confirm: () => void
}) {
  return <div data-standalone-confirm={standalone} className="grid gap-(--space-em-75) text-center">
    <p>{children}</p>
    <SheetActions>
      <Key disabled={busy} onClick={cancel}>Cancel</Key>
      <DangerAction disabled={busy} onClick={confirm}>{label}</DangerAction>
    </SheetActions>
  </div>
}
