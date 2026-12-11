import { useState, type ReactNode } from 'react'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command'
import { DialogShortcut, DialogTrigger } from '@ui-sdk/react/dialog'
import { MagnifierIcon } from '@solar-icons/react/linear'
import { Button } from './button'
import { Dialog, DialogClose, DialogHeading } from './dialog'

type CommandOption = { value: string; label: string; icon: ReactNode; detail?: string; onSelect: () => void }

export function CommandPalette({ title, searchLabel, icon, emptyMessage, shortcut, items }: {
  title: string; searchLabel: string; icon: ReactNode; emptyMessage: string; shortcut: string; items: CommandOption[]
}) {
  const [open, setOpen] = useState(false)
  return <Dialog open={open} onOpenChange={setOpen} initialFocus="[data-slot=command-input]"
    trigger={<DialogTrigger shortcut={shortcut} aria-label={title}
      className="flex h-8 w-56 max-w-full items-center gap-2 rounded-[var(--room-radius)] border border-[var(--rim)] bg-[var(--bar-fill)] px-2 text-xs text-[var(--text)] shadow-sm backdrop-blur-md hover:bg-[var(--workbench)]">
      {icon}<span>{title}</span>
      <DialogShortcut className="ms-auto border-s border-[var(--rim)] ps-2 text-[10px] text-[var(--muted)]" />
    </DialogTrigger>}
    backdropClassName="bg-black/20 backdrop-blur-[1px]"
    className="w-[min(24rem,calc(100%_-_2rem))] gap-0 overflow-hidden rounded-(--surface-radius) border border-[var(--rim)] bg-[var(--workbench)] p-0
      [--surface-border:1px] [--surface-padding:--spacing(1)] [--surface-radius:calc(var(--radius-sm)_+_var(--surface-border)_+_var(--surface-padding))] text-[var(--text)] shadow-xl"
    onKeyDownCapture={event => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    }}>
    <DialogHeading title={title} hiddenTitle />
    <Command onAction={() => setOpen(false)} className="w-full border-0 bg-transparent p-0 text-[var(--text)] shadow-none">
      <div className="flex h-12 items-center gap-2 rounded-t-[calc(var(--surface-radius)_-_var(--surface-border))] border-b border-[var(--rim)] px-3 focus-within:inset-ring-2 focus-within:inset-ring-[var(--text)]">
        <MagnifierIcon aria-hidden="true" size={19} />
        <CommandInput aria-label={searchLabel} placeholder={searchLabel + '…'} className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-[var(--text)] shadow-none focus-visible:outline-none! placeholder:text-[var(--muted)]" />
        <DialogClose render={<Button variant="unstyled" />} aria-label="Close search" className="rounded-[var(--room-radius)] border border-[var(--rim)] bg-transparent px-1.5 py-0.5 text-[10px] text-[var(--muted)] shadow-none">Esc</DialogClose>
      </div>
      <CommandEmpty className="data-empty:px-4 data-empty:py-5 text-xs text-[var(--muted)]">{emptyMessage}</CommandEmpty>
      <CommandList className="max-h-[44dvh] overflow-auto p-(--surface-padding)">
        {items.map(item => <CommandItem key={item.value} value={item.value} label={item.label} onSelect={item.onSelect}
          className="gap-2 rounded-inset px-2 py-1.5 text-sm data-highlighted:bg-[var(--chrome)]">
          {item.icon}<span>{item.label}</span>
          {item.detail && <small className="ms-auto text-[11px] text-[var(--muted)]">{item.detail}</small>}
        </CommandItem>)}
      </CommandList>
    </Command>
  </Dialog>
}
