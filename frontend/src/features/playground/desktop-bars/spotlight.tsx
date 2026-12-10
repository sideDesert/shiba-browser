import { useState } from 'react'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command'
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogShortcut, DialogTitle, DialogTrigger } from '@ui-sdk/react/dialog'
import { MagnifierIcon } from '@solar-icons/react/linear'
import { AppIcon, appIds, apps } from '../../desktop/apps'
import type { DesktopBarProps } from '../../desktop/bars'

export function Spotlight({ windows }: DesktopBarProps) {
  const [open, setOpen] = useState(false)
  return <header className="relative z-10 flex h-12 items-center justify-center px-3">
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger shortcut="mod+k" aria-label="Search apps" className="flex h-8 w-56 max-w-full items-center gap-2 rounded-[var(--room-radius)] border border-[var(--rim)] bg-[var(--bar-fill)] px-2 text-xs text-[var(--text)] shadow-sm backdrop-blur-md hover:bg-[var(--workbench)]">
        <img alt="" src="/assets/brand/shiba-mark.webp" width="19" height="19" />
        <span>Search apps</span>
        <DialogShortcut className="ms-auto border-s border-[var(--rim)] ps-2 text-[10px] text-[var(--muted)]" />
      </DialogTrigger>
      <DialogBackdrop className="bg-black/20 backdrop-blur-[1px]" />
      <DialogContent className="w-[min(24rem,calc(100%_-_2rem))] gap-0 overflow-hidden rounded-(--surface-radius) border border-[var(--rim)] bg-[var(--workbench)] p-0
        [--surface-border:1px] [--surface-padding:--spacing(1)] [--surface-radius:calc(var(--radius-sm)_+_var(--surface-border)_+_var(--surface-padding))] text-[var(--text)] shadow-xl" initialFocus="[data-slot=command-input]"
        onKeyDownCapture={event => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
        }}>
        <DialogTitle className="sr-only">Search apps</DialogTitle>
        <Command onAction={value => {
          const app = appIds.find(id => id === value)
          if (app) windows.open(app)
          setOpen(false)
        }} className="w-full border-0 bg-transparent p-0 text-[var(--text)] shadow-none">
          <div className="flex h-12 items-center gap-2 rounded-t-[calc(var(--surface-radius)_-_var(--surface-border))] border-b border-[var(--rim)] px-3 focus-within:inset-ring-2 focus-within:inset-ring-[var(--text)]">
            <MagnifierIcon aria-hidden="true" size={19} />
            <CommandInput aria-label="Find an app" placeholder="Find an app…" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-[var(--text)] shadow-none focus-visible:outline-none! placeholder:text-[var(--muted)]" />
            <DialogClose aria-label="Close search" className="rounded-[var(--room-radius)] border border-[var(--rim)] bg-transparent px-1.5 py-0.5 text-[10px] text-[var(--muted)] shadow-none">Esc</DialogClose>
          </div>
          <CommandEmpty className="data-empty:px-4 data-empty:py-5 text-xs text-[var(--muted)]">No matching apps</CommandEmpty>
          <CommandList className="max-h-[44dvh] overflow-auto p-(--surface-padding)">
            {appIds.map(id => {
              const running = windows.windows.find(item => item.id === id)
              const status = id === windows.active ? 'Active' : running && (running.minimized ? 'Minimized' : 'Open')
              return <CommandItem key={id} value={id} label={apps[id].name} className="gap-2 rounded-inset px-2 py-1.5 text-sm data-highlighted:bg-[var(--chrome)]">
                <AppIcon id={id} selected={id === windows.active} />
                <span>{apps[id].name}</span>
                {status && <small className="ms-auto text-[11px] text-[var(--muted)]">{status}</small>}
              </CommandItem>
            })}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  </header>
}
