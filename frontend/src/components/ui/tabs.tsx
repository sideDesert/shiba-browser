import type { ComponentProps } from 'react'
import { TabsList as List, TabsPanel as Panel, TabsTab as Tab } from '@ui-sdk/react/tabs'
export { Tabs } from '@ui-sdk/react/tabs'

const list = `flex items-stretch gap-(--space-2) [max-inline-size:100%] p-0 [border:1px_solid_var(--rim)]
  rounded-full [background:var(--chrome)] [box-shadow:none]
  data-[variant=screen]:justify-between data-[variant=screen]:items-center
  data-[variant=screen]:border-0 data-[variant=screen]:[border-bottom:.23cqw_dotted]
  data-[variant=screen]:rounded-none data-[variant=screen]:[background:transparent]
  data-[variant=screen]:[--pitch:var(--tab-pitch,.29cqw)]
  handheld:pointer-coarse:data-[variant=screen]:[--tab-pitch:min(.49cqw,calc(var(--type-micro)/7))]`

const tab = `flex flex-1 items-center justify-center gap-(--space-7) [min-inline-size:0] [min-block-size:44px] py-0
  px-(--space-2) [border:3px_solid_transparent] rounded-full [background:transparent] bg-clip-padding
  text-(--muted) [box-shadow:none] text-(length:--text-sm) font-medium leading-[1.2] whitespace-normal
  text-center cursor-pointer data-selected:bg-(--workbench) data-selected:text-(--text)
  data-selected:[box-shadow:inset_0_0_0_1px_var(--rim)] focus-visible:[outline:2px_solid_var(--text)]
  focus-visible:-outline-offset-2
  pointer-fine:hover:[[data-slot=tabs-list]:not([data-variant=screen])>&:not([data-selected],:disabled)]:text-(--text)
  pointer-fine:hover:[[data-slot=tabs-list]:not([data-variant=screen])>&:not([data-selected],:disabled)]:bg-(--raised)
  [[data-variant=screen]>&]:flex-none
  [[data-variant=screen]>&]:[min-block-size:5cqw] [[data-variant=screen]>&]:h-auto
  handheld:[[data-variant=screen]>&]:[min-block-size:2.75rem] handheld:[[data-variant=screen]>&]:min-w-11
  [[data-variant=screen]>&]:mb-0 [[data-variant=screen]>&]:p-0 [[data-variant=screen]>&]:border-0
  [[data-variant=screen]>&]:rounded-none [[data-variant=screen]>&]:text-inherit
  [[data-variant=screen]>&]:[background:transparent] [[data-variant=screen]>&]:[box-shadow:none]
  [[data-variant=screen]>&:not([data-selected],:hover,:focus-visible)]:opacity-68`

function classes<S>(base: string, extra?: string | ((state: S) => string | undefined)) {
  return (state: S) => [base, typeof extra === 'function' ? extra(state) : extra].filter(Boolean).join(' ')
}

export function TabsList({ className, ...props }: ComponentProps<typeof List>) {
  return <List {...props} className={classes(list, className)} />
}

export function TabsTab({ className, ...props }: ComponentProps<typeof Tab>) {
  return <Tab {...props} className={classes(tab, className)} />
}

export function TabsPanel({ className, ...props }: ComponentProps<typeof Panel>) {
  return <Panel {...props} className={classes('data-[size=flush]:[padding-block-start:0]', className)} />
}
