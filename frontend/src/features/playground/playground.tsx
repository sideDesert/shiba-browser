import { useState } from 'react'
import { SegmentedControl, SegmentedControlItem } from '../../shared/ui/segmented-control'
import { Link } from '@tanstack/react-router'
import { ThemeContext, type Theme } from '../../shared/theme/theme'
import { findPrototype, prototypes } from './catalog'

export function Playground({ prototypeId }: { prototypeId: string }) {
  const [theme, setTheme] = useState<Theme>('system')

  const selected = findPrototype(prototypeId)
  if (!selected) throw new Error('Unknown playground prototype')
  const comparingBars = selected.id === 'desktop-bars'

  return (
    <ThemeContext.Provider value={{ theme, selectTheme: setTheme }}>
    <div className="playground
        [background:var(--canvas)_var(--desktop-art)_center_/_cover] [color:var(--text)] grid min-h-[100dvh]
        content-center justify-items-center p-[clamp(12px,_5vw,_64px)]
        [&_:is([data-slot='input'],_[data-slot='checkbox'],_.ticket-button)]:rounded-[var(--room-radius)]
        [&_.specimen-controls_:is(input,[data-slot='checkbox'])]:[background:var(--raised)]
        [&_.specimen-controls_:is(input,[data-slot='checkbox'])]:[color:var(--text)]
        [&_.specimen-controls_:is(input,[data-slot='checkbox'])]:[border:1px_solid_var(--rim)]
        [&:is([data-surface='browser-room'],[data-surface='desktop'],[data-surface='room-layouts'],[data-surface='cinema'])]:content-start
        [&:is([data-surface='browser-room'],[data-surface='desktop'],[data-surface='room-layouts'],[data-surface='cinema'])]:p-[clamp(12px,_3vw,_40px)_clamp(10px,_4vw,_72px)_clamp(12px,_3vw,_40px)]
        [&:is([data-surface='browser-room'],[data-surface='desktop'],[data-surface='room-layouts'],[data-surface='cinema'])_.playground-window]:w-[min(100%,_1336px)]
        data-[surface=desktop-bars]:p-0" data-theme={theme} data-surface={selected.id}>
      <div className={comparingBars
        ? 'playground-window grid h-[max(100dvh,480px)] w-full min-w-0 grid-rows-[auto_minmax(0,1fr)_72px] bg-[var(--workbench)] [&_.proto-picker]:whitespace-nowrap'
        : 'playground-window w-[min(100%,_800px)] overflow-hidden [background:var(--workbench)] [border:1px_solid_var(--rim)] rounded-[var(--room-radius)] [box-shadow:0_14px_48px_#25142133]'}>
        <header className="playground-bar flex flex-wrap items-center justify-between gap-[8px_12px] p-[10px_16px]
        [background:color-mix(in_srgb,_var(--workbench)_84%,_var(--secondary))]
        [border-bottom:1px_solid_var(--rim)] text-[14px] [@media(max-width:680px)]:p-[8px_10px]">
          <div className="flex items-center gap-2">
            <img alt="" src="/assets/brand/shiba-mark.webp" width="24" height="24" />
            <span className="font-semibold">Shiba</span>
            <span aria-hidden="true" className="opacity-40">/</span>
            <span>Playground</span>
          </div>
          <nav aria-label="Component prototypes" className="playground-nav flex flex-wrap gap-[3px] [&_a]:p-[5px_9px] [&_a]:rounded-[var(--room-radius)]
        [&_a]:[color:var(--muted)] [&_a]:text-[12px] [&_a[aria-current='page']]:[background:var(--workbench)]
        [&_a[aria-current='page']]:[color:var(--text)] [&_a:hover]:[text-decoration:underline]
        [&_a:hover]:[text-underline-offset:3px] [@media(max-width:680px)]:[order:1]
        [@media(max-width:680px)]:basis-[100%]">
            {prototypes.map(({ id, title }) => <Link key={id} to="/playground" search={{ component: id }}
              aria-current={id === selected.id ? 'page' : undefined}>{title}</Link>)}
          </nav>
          <SegmentedControl aria-label="Theme" value={theme}
            onValueChange={value => { if (value === 'system' || value === 'light' || value === 'dark') setTheme(value) }}>
            <SegmentedControlItem value="system">System</SegmentedControlItem>
            <SegmentedControlItem value="light">Light</SegmentedControlItem>
            <SegmentedControlItem value="dark">Dark</SegmentedControlItem>
          </SegmentedControl>
        </header>
        {selected.id === 'primary-button' && <h1 className="px-5 py-4 text-xl font-semibold tracking-tight">{selected.title}</h1>}
        <selected.Preview key={selected.id} />
      </div>
    </div>
    </ThemeContext.Provider>
  )
}
