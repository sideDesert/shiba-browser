import type { ReactNode } from 'react'

const screen = `shiba-screen isolate relative min-w-0 text-(--screen-phosphor) rounded-(--screen-radius)
  data-[density=fine]:[--pitch:2px] data-[density=fine]:[&_.glyph-text_path]:[stroke-width:.94]
  data-[density=large]:data-[size]:[--pitch:4px] data-[glow=bright]:[--bloom:6px] data-[glow=off]:[--bloom:0px]`

const sizes = {
  standard: 'p-(--space-16)',
  compact: `grid items-center min-h-(--toolbar-control-height) px-(--space-12) py-(--space-5)
    motion-safe:has-[.glyph-marquee[data-moving]]:overflow-clip`,
  counter: `grid place-items-center h-(--toolbar-control-height) px-(--space-8)
    data-[size=counter]:[--pitch:1.5px] data-[size=counter]:[--screen-radius:var(--radius-md)]`,
  tooltip: `grid px-(--space-8) py-(--space-5) data-[size=tooltip]:[--pitch:1.5px]
    data-[size=tooltip]:[--screen-radius:var(--radius-md)] data-[glow=soft]:[--bloom:2px]`,
  lounge: `flex h-full flex-col items-center justify-center overflow-hidden gap-(--space-4) p-(--space-4) [container-type:size]
    [--screen-bezel:var(--tomoshibi-bezel)] [--screen-dormant:var(--tomoshibi-dormant)]
    [--screen-glass:var(--tomoshibi-glass)] [--screen-phosphor:var(--tomoshibi-phosphor)]
    data-[size=lounge]:[box-shadow:inset_0_0_4px_var(--screen-bezel),0_2px_0_var(--screen-bezel),2px_6px_6px_var(--window-shade)]`,
}

export type GlyphScreenProps = {
  children: ReactNode
  size?: keyof typeof sizes
  density?: 'fine' | 'regular' | 'large'
  glow?: 'off' | 'soft' | 'bright'
  grid?: boolean
  reflection?: boolean
}

export function GlyphScreen({ children, size = 'standard', density = 'regular', glow = 'soft', grid = true, reflection = true }: GlyphScreenProps) {
  return <div className={screen + ' ' + sizes[size]} data-size={size} data-density={density} data-glow={glow}
    data-grid={grid || undefined} data-reflection={reflection || undefined}>
    {children}
  </div>
}
