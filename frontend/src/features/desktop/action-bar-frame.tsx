import type { ReactNode } from 'react'
import { BrandMark } from './brand-mark'
import { Screw } from './screw'

export function ActionBarFrame({ on, display, children }: { on: boolean; display: ReactNode; children: ReactNode }) {
  return (
    <div className={`
      action-bar select-none grid grid-cols-[auto_1fr_minmax(0,2fr)_1fr_auto] gap-(--space-12) items-center
      py-(--space-4) px-(--space-12) [&[data-off]_.action-display_.shiba-screen>*]:invisible
      max-[1130.01px]:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto]
      max-[760.01px]:grid-cols-[auto_1fr_auto_auto] max-[760.01px]:[gap:var(--space-6)_var(--space-12)]
      max-[605.01px]:grid-cols-[auto_1fr_auto] max-[605.01px]:justify-items-center
    `} role="group" aria-label="Shiba controls" data-off={!on || undefined}>
      <Screw rotation={-12} />
      <BrandMark />
      <div className={`
        action-display max-[760.01px]:row-start-2 max-[760.01px]:col-span-full max-[605.01px]:justify-self-stretch
      `} inert={!on}>{display}</div>
      <div className={`
        action-bank flex items-center gap-(--space-12) justify-self-end max-[605.01px]:row-start-3
        max-[605.01px]:col-span-full max-[605.01px]:justify-self-center max-[336.01px]:gap-(--space-6)
      `}>
        {children}
      </div>
      <Screw rotation={18} />
    </div>
  )
}
